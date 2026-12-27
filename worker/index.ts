import { discovery, trimSignals } from "./discovery";
import { ops } from "./operations";
import { billing, webhook, sweepBilling } from "./billing";
import { incident, maintenance } from "./guard";
import { Hono } from "hono";
import { z } from "zod";
import { accounts, identify } from "./auth";
import { library, guestAccess } from "./library";
import { repair, auditCopies } from "./mirror";
import { collect, transfers } from "./files";
import { check, Fault, rate, sql, hash, type Bindings } from "./common";
const app = new Hono<Bindings>();
app.use("/api/*", async (c, next) => {
  await next();
  c.header("Cache-Control", "private, no-store");
  c.header("Referrer-Policy", "no-referrer");
  c.header("Cross-Origin-Resource-Policy", "same-origin");
  c.header("X-Robots-Tag", "noindex, nofollow");
  c.header("X-Frame-Options", "DENY");
  c.header("X-Content-Type-Options", "nosniff");
});
app.get("/", (c) => c.redirect("/OneAlbum/", 308));
app.use("/api/*", async (c, next) => {
  const url = new URL(c.req.url);
  check(
    c.env.BETTER_AUTH_SECRET?.length >= 32 &&
      (c.env.ORIGIN === url.origin || c.env.PREVIOUS_ORIGIN === url.origin),
    "Site configuration unavailable.",
    503,
  );
  const group =
    /^\/api\/(auth|support|stripe|pulse)(?:\/|$)/.exec(c.req.path)?.[1] ||
    (c.req.path.endsWith("/enter") ? "enter" : "");
  if (group) {
    const key = await hash(
      [
        c.env.BETTER_AUTH_SECRET,
        "edge",
        group,
        c.req.header("cf-connecting-ip") || "local",
      ].join(":"),
    );
    const { success } = await c.env.PUBLIC_GUARD.limit({ key });
    if (!success) {
      c.header("Retry-After", "60");
      throw new Fault(429, "Please wait a minute before trying again.");
    }
  }
  if (c.req.path === "/api/stripe/webhook") return webhook(c);
  const method = c.req.method;
  const source = c.req.header("Origin"),
    site = c.req.header("Sec-Fetch-Site");
  check(
    (!source || source === url.origin) &&
      (!site || site === "same-origin" || site === "none"),
    "Use the AlbumDays site.",
    403,
  );
  if (!["GET", "HEAD"].includes(method)) {
    check(
      source === url.origin && c.req.header("X-AlbumDays") === "1",
      "Use the AlbumDays site.",
      403,
    );
    const max =
      c.req.path === "/api/pulse"
        ? 195
        : method === "PUT"
          ? 8388608
          : /\/(?:auth|support|tickets|admin|billing|checkout|portal|report)(?:\/|$)/.test(
                c.req.path,
              )
            ? 32768
            : 1000000;
    const length = Number(c.req.header("Content-Length"));
    check(
      Number.isSafeInteger(length) &&
        length >= 0 &&
        length <= max &&
        !c.req.header("Content-Encoding"),
      "Check the upload size.",
      413,
    );
  }
  if (!c.req.path.includes("/files/"))
    check(c.req.header("X-AlbumDays") === "1", "Use the AlbumDays site.", 403);
  await next();
});
app.use("/api/me/*", async (c, next) => {
  await identify(c);
  check(c.var.owner, "Sign in to open your albums.", 401);
  // This header is a precondition, never an identity source. A tab can be
  // mid-upload or paginating when the browser signs into another account.
  const expected = c.req.header("X-AlbumDays-Library");
  check(expected === undefined || expected === c.var.owner,
    "This browser changed accounts. Reopen your library.", 401);
  if (
    c.var.restricted &&
    c.req.method !== "GET" &&
    !/^\/api\/me\/(files|delete|cancel|revoke|sessions\/remove|tickets(?:\/reply)?|portal|billing\/(?:cancel|end|abandon|sync)|export)$/.test(
      c.req.path,
    )
  )
    check(
      false,
      "This account is restricted. You can download or remove files and contact support.",
      403,
    );
  if (c.req.method !== "GET") await rate(c, "write", 300, 60, c.var.owner);
  await next();
});
app.use("/api/g/:album/:mode/*", async (c, next) => {
  await guestAccess(c);
  await next();
});
// Only expose a binary result. Do not disclose bucket data, counters or user identifiers.
app.get("/api/health/pilot", (c) => {
  const ok =
    c.env.STAFF_MODE === "locked" &&
    c.env.BILLING_MODE === "off" &&
    !c.env.STRIPE_CONFIG;
  return c.json({ ok }, ok ? 200 : 503);
});
app.get("/api/health", async (c) => {
  const r = await sql(
    c.env,
    `SELECT completed,failures FROM maintenance WHERE id=1 AND NOT EXISTS(SELECT 1 FROM media WHERE retries>=3)`,
  ).first<{ completed: number; failures: number }>();
  const ok = !!r && r.completed > Date.now() - 35 * 60000 && r.failures < 3;
  return c.json({ ok }, ok ? 200 : 503);
});
app.route("/", discovery);
app.route("/api", accounts);
app.route("/api", billing);
app.route("/api", ops);
app.route("/api", library);
app.route("/api/me", transfers);
app.route("/api/g/:album/:mode", transfers);
app.notFound((c) => c.json({ error: "Page unavailable." }, 404));
app.onError((e, c) => {
  if (e instanceof Fault) {
    if (e.status === 503 || e.status === 429)
      console.warn({ event: "media_unavailable", status: e.status });
    return c.json({ error: e.message }, e.status);
  }
  if (e instanceof z.ZodError)
    return c.json({ error: "Check the details and try again." }, 400);
  if (/event_locked|billing_open/.test(e.message))
    return c.json(
      {
        error:
          "Finish Checkout or end your active plan before removing this item.",
      },
      409,
    );
  if (/staff_protected/.test(e.message))
    return c.json(
      {
        error:
          "Remove the staff grant before changing recovery or deleting this account.",
      },
      409,
    );
  if (/_limit|library_full/.test(e.message))
    return c.json(
      { error: "Storage limit reached. Free space or try later." },
      409,
    );
  if (/UNIQUE|stale|unavailable|constraint/i.test(e.message))
    return c.json(
      { error: "This item changed or already exists. Refresh and try again." },
      409,
    );
  c.executionCtx.waitUntil(incident(c.env, "server_error"));
  console.error({
    event: "request_failed",
    class: e.name,
    db: e.message.includes("D1_ERROR"),
  });
  return c.json(
    { error: "We couldn’t finish that. Please retry shortly." },
    503,
  );
});
export default {
  fetch: app.fetch,
  scheduled: async (_event: ScheduledController, env: Env) => {
    // Isolate maintenance tasks. A single broken bucket must not stop expiration
    // or delay repair on the other store. A missing heartbeat is detectable.
    const checked = Date.now();
    let errors = 0;
    for (const run of [
      collect,
      repair,
      auditCopies,
      maintenance,
      sweepBilling,
      trimSignals,
    ]) {
      try {
        errors += await run(env);
      } catch {
        errors++;
        console.warn({ event: "maintenance_error" });
      }
    }
    const cap = await sql(
      env,
      "SELECT originals,previews FROM capacity WHERE id=1",
    ).first<{ originals: number; previews: number }>();
    if (
      !cap ||
      cap.originals >= 7200000000 ||
      cap.previews >= 3600000000 ||
      cap.originals + cap.previews >= 8100000000
    ) {
      errors++;
      console.warn({ event: "capacity_warning" });
    }
    await sql(
      env,
      "UPDATE maintenance SET checked=?,completed=?,failures=CASE WHEN ?=0 THEN 0 ELSE failures+1 END WHERE id=1 AND checked<?",
      checked,
      Date.now(),
      errors,
      checked,
    ).run();
  },
} satisfies ExportedHandler<Env>;
