import { audit, incident } from "./guard";
import { APIError } from "better-auth/api";
import { betterAuth } from "better-auth/minimal";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { passkey } from "@better-auth/passkey";
import { drizzle } from "drizzle-orm/d1";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import * as schema from "./schema";
import {
  type Bindings,
  type Ctx,
  random,
  sql,
  rate,
  fresh,
  check,
  hash,
} from "./common";

function auth(c: Ctx) {
  const env = c.env,
    db = drizzle(env.DB, { schema }),
    origin = new URL(c.req.url).origin;
  const recovery = c.req.header("X-AlbumDays-Recovery");
  return betterAuth({
    appName: "AlbumDays",
    baseURL: origin,
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: [origin],
    database: drizzleAdapter(db, {
      provider: "sqlite",
      schema,
      transaction: false,
    }),
    session: {
      expiresIn: 60 * 60 * 24 * 30,
      disableSessionRefresh: true,
      freshAge: 900,
    },
    advanced: {
      cookiePrefix: "albumdays",
      useSecureCookies: origin.startsWith("https:"),
      ipAddress: { disableIpTracking: true },
      defaultCookieAttributes: { httpOnly: true, sameSite: "lax" },
    },
    rateLimit: { enabled: false }, // D1 limiter wraps the allowlisted endpoints below across all isolates.
    logger: { disabled: true },
    onAPIError: {
      onError() {
        console.warn({ event: "auth_failed" });
      },
    },
    plugins: [
      passkey({
        rpName: "AlbumDays",
        rpID: new URL(origin).hostname,
        origin,
        authenticatorSelection: {
          residentKey: "required",
          requireResidentKey: true,
          userVerification: "required",
        },
        registration: {
          requireSession: false,
          resolveUser: async () => {
            if (recovery) {
              const account = await db
                .select({ id: schema.user.id })
                .from(schema.user)
                .where(eq(schema.user.recovery, await hash(recovery)))
                .get();
              if (!account)
                throw new APIError("BAD_REQUEST", {
                  message: "Expired recovery code",
                });
              return {
                id: account.id,
                name: "AlbumDays " + account.id.slice(0, 6),
              };
            }
            const id = random();
            return { id, name: "AlbumDays " + id.slice(0, 6) };
          },
          afterVerification: async ({ user, verification }) => {
            // A registration challenge carries only a server-issued identity.
            const existing = await sql(
              env,
              "SELECT id FROM user WHERE id=?",
              user.id,
            ).first();
            if (existing) {
              if (c.var.owner === user.id && c.var.fresh) return;
              if (!recovery)
                throw new APIError("UNAUTHORIZED", {
                  message: "Sign in again",
                });
              const result = await sql(
                env,
                "UPDATE user SET recovery=NULL,revision=revision+1 WHERE id=? AND recovery=? RETURNING id",
                user.id,
                await hash(recovery),
              ).first();
              if (!result)
                throw new APIError("BAD_REQUEST", {
                  message: "Expired recovery code",
                });
              c.set("recovered", {
                user: user.id,
                credential: verification.registrationInfo!.credential.id,
              });
              await sql(
                env,
                "DELETE FROM session WHERE userId=?",
                user.id,
              ).run();
            } else {
              if (recovery)
                throw new APIError("BAD_REQUEST", {
                  message: "Expired recovery code",
                });
              const now = new Date();
              await db.insert(schema.user).values({
                id: user.id,
                name: "",
                email: user.id + "@passkey.invalid",
                emailVerified: false,
                createdAt: now,
                updatedAt: now,
              });
            }
          },
        },
      }),
    ],
  });
}
export async function identify(c: Ctx) {
  if (!c.req.header("Cookie")?.includes("albumdays.session_token=")) return;
  const session = await auth(c).api.getSession({ headers: c.req.raw.headers });
  if (session) {
    c.set("owner", session.user.id);
    c.set("signed", session.session.createdAt.getTime());
    c.set("sessionId", session.session.id);
    c.set(
      "restricted",
      !!(await sql(
        c.env,
        "SELECT restricted FROM user WHERE id=?",
        session.user.id,
      ).first<number>("restricted")),
    );
    c.set("fresh", Date.now() - session.session.createdAt.getTime() < 900000);
  }
}
export const accounts = new Hono<Bindings>();
accounts.on(["GET", "POST"], "/auth/*", async (c) => {
  const path = c.req.path.slice("/api/auth/".length);
  const options = [
    "passkey/generate-register-options",
    "passkey/generate-authenticate-options",
  ];
  const verify = [
    "passkey/verify-registration",
    "passkey/verify-authentication",
  ];
  check(
    c.req.method === "GET"
      ? options.includes(path)
      : [...verify, "sign-out"].includes(path),
    "Unknown endpoint.",
    404,
  );
  check(
    !new URL(c.req.url).search && c.req.header("X-AlbumDays") === "1",
    "Invalid sign-in request.",
    403,
  );
  await rate(c, "auth", 30);
  if (path.includes("regist")) {
    await identify(c);
    if (c.var.owner) fresh(c);
    if (path === "passkey/generate-register-options") {
      await rate(c, "registration", 12, 3600);
      if (!c.var.owner && !c.req.header("X-AlbumDays-Recovery")) {
        check(
          await sql(
            c.env,
            "SELECT 1 FROM controls WHERE registration=1",
          ).first(),
          "New signups are paused.",
          503,
        );
        await rate(c, "new-accounts", 500, 86400, "project");
      }
    }
  }
  const r = await auth(c).handler(c.req.raw);
  if (!r.ok) {
    await incident(c.env, "auth_failure");
    return c.json(
      {
        error:
          "Could not verify your passkey or recovery code. Please try again.",
      },
      400,
    );
  }
  if (path === "passkey/generate-register-options" && c.var.owner) {
    // Better Auth defaults to the database email when adding a second key.
    // Keep the same recognizable account label on every authenticator.
    const data = (await r.json()) as {
      user: { name: string; displayName: string };
    };
    const label = "AlbumDays " + c.var.owner.slice(0, 6);
    data.user = { ...data.user, name: label, displayName: label };
    const reply = new Headers({ "Content-Type": "application/json" });
    for (const value of r.headers.getSetCookie())
      reply.append("set-cookie", value);
    return new Response(JSON.stringify(data), { headers: reply });
  }
  if (options.includes(path)) return r;
  const recovered = c.var.recovered;
  if (recovered) {
    // Remove old credentials only once the replacement has been persisted.
    const { user, credential } = recovered;
    await c.env.DB.batch([
      sql(
        c.env,
        "INSERT INTO checks SELECT EXISTS(SELECT 1 FROM passkey WHERE userId=? AND credentialID=?)",
        user,
        credential,
      ),
      sql(
        c.env,
        "DELETE FROM passkey WHERE userId=? AND credentialID<>?",
        user,
        credential,
      ),
      sql(c.env, "DELETE FROM checks"),
    ]);
  }
  // Never return session tokens, passkey material, or adapter fields to client code.
  const headers = new Headers({ "Content-Type": "application/json" });
  for (const v of r.headers.getSetCookie()) headers.append("set-cookie", v);
  return new Response('{"ok":true}', { headers });
});
accounts.post("/me/recovery", async (c) => {
  fresh(c);
  const code = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString(
    "base64url",
  );
  await sql(
    c.env,
    "UPDATE user SET recovery=?,revision=revision+1 WHERE id=?",
    await hash(code),
    c.var.owner,
  ).run();
  await audit(c.env, c.var.owner, "recovery.rotate").run();
  return c.json({ code });
});
accounts.post("/me/revoke", async (c) => {
  fresh(c);
  const session = await auth(c).api.getSession({ headers: c.req.raw.headers });
  check(session, "Please sign in.", 401);
  await sql(
    c.env,
    "DELETE FROM session WHERE userId=? AND id<>?",
    c.var.owner,
    session.session.id,
  ).run();
  await audit(c.env, c.var.owner, "sessions.revoke").run();
  return c.json({ ok: true });
});
accounts.post("/me/delete", async (c) => {
  fresh(c);
  const id = c.var.owner;
  check(c.req.header("X-Confirm") === "DELETE", "Confirm account deletion.");
  check(
    !(await sql(
      c.env,
      "SELECT 1 FROM media WHERE owner=? LIMIT 1",
      id,
    ).first()),
    "Empty Trash and wait for pending storage cleanup before deleting your account.",
    409,
  );
  await c.env.DB.batch([
    sql(
      c.env,
      "INSERT INTO checks SELECT NOT EXISTS(SELECT 1 FROM media WHERE owner=?)",
      id,
    ),
    sql(c.env, "UPDATE orders SET album=NULL WHERE owner=?", id),
    sql(
      c.env,
      "DELETE FROM audit WHERE actor=? AND action NOT LIKE 'staff.%'",
      id,
    ),
    sql(c.env, "UPDATE audit SET target=NULL WHERE target=?", id),
    audit(c.env, null, "account.deleted"),
    sql(c.env, "DELETE FROM albums WHERE owner=?", id),
    sql(c.env, "DELETE FROM circles WHERE owner=?", id),
    sql(c.env, "DELETE FROM user WHERE id=?", id),
    sql(c.env, "DELETE FROM checks"),
  ]);
  return c.json({ ok: true });
});
