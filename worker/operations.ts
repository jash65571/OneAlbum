import { createHmac, timingSafeEqual } from "node:crypto";
import { Hono } from "hono";
import { z } from "zod";
import { categories } from "../components/plans";
import {
  sql,
  check,
  hash,
  uid,
  random,
  rate,
  label,
  body,
  fresh,
  type Ctx,
  type Bindings,
} from "./common";
import { operator, audit, type Role } from "./guard";
export const ops = new Hono<Bindings>();
const msg = z
  .string()
  .trim()
  .min(8)
  .max(1600)
  .regex(/^[^\u0000-\u0008\u000b-\u001f\u007f]*$/)
  .refine(
    (s) =>
      !/(?:#access=|(?:sk|rk)_(?:test|live)_|whsec_|\b(?:\d[ -]?){14,19}\b|\b[A-Za-z0-9_-]{43}\b)/i.test(
        s,
      ),
    "Remove payment details, private links and access codes.",
  );
const newCase = z
  .object({
    category: z.enum(categories),
    text: msg,
    album: uid.optional(),
    media: uid.optional(),
    trap: z.literal("").optional(),
    token: uid.optional(),
  })
  .strict();
const code = z.string().regex(/^[a-zA-Z0-9_-]{43}$/);
const ticketSelect =
  "SELECT id,category,album,media,status,created,updated,version FROM tickets ";
const assertion = (env: Env) =>
  sql(env, "INSERT INTO checks SELECT changes()=1");
const end = (env: Env) => sql(env, "DELETE FROM checks");
ops.get("/support/availability", async (c) => {
  const staffed =
    c.env.STAFF_MODE === "enabled" &&
    !!(await sql(
      c.env,
      "SELECT 1 FROM staff s JOIN user u ON u.id=s.owner WHERE s.role IN ('admin','support') AND u.restricted=0 LIMIT 1",
    ).first());
  return c.json({ staffed });
});
ops.get("/support/challenge", async (c) => {
  await rate(c, "support-start", 20, 3600);
  await rate(c, "support-global", 2500, 86400, "project");
  const token = random();
  await sql(
    c.env,
    "INSERT INTO challenge VALUES(?,?)",
    await hash(token),
    Date.now() + 600000,
  ).run();
  return c.json({ token });
});
async function submit(c: Ctx, kind: "owner" | "guest" | "public") {
  const a = await body(c, newCase);
  const guest = c.var.guest;
  const env = c.env,
    id = random(),
    owner = kind === "owner" ? c.var.owner : null,
    album = guest?.id || a.album || null;
  await rate(c, "support-create", 6, 3600, owner || undefined);
  // Only an accepted submission should consume the shared daily allowance.
  check(!a.media || album);
  if (kind === "public") check(!a.album && !a.media && a.token);
  if (guest) check(!a.album && (!a.media || guest.role !== "upload"));
  if (owner && album)
    check(
      await sql(
        env,
        "SELECT 1 FROM albums WHERE owner=? AND id=?",
        owner,
        album,
      ).first(),
      "Album unavailable.",
      404,
    );
  if (a.media)
    check(
      await sql(
        env,
        "SELECT 1 FROM media WHERE id=? AND album=? AND state='ready'" +
          (guest
            ? " AND held=0 AND quarantined=0 AND trashedAt IS NULL" +
              (guest.role === "preview" ? " AND failed=0" : "")
            : ""),
        a.media,
        album,
      ).first(),
      "File unavailable.",
      404,
    );
  const secret = owner
    ? null
    : Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString(
        "base64url",
      );
  const at = Date.now();
  const dayEnd = (Math.floor(at / 86400000) + 1) * 86400000;
  const daily = await hash(
    [env.BETTER_AUTH_SECRET, "support-daily", "project", dayEnd].join(":"),
  );
  try {
    await env.DB.batch([
      ...(kind === "public"
        ? [
            sql(
              env,
              "DELETE FROM challenge WHERE token=? AND expires>? AND expires<=?",
              await hash(a.token!),
              at,
              at + 599000,
            ),
            assertion(env),
            end(env),
          ]
        : []),
      sql(
        env,
        "INSERT INTO limits(id,requests,ends) VALUES(?,1,?) ON CONFLICT(id) DO UPDATE SET requests=requests+1",
        daily,
        dayEnd,
      ),
      sql(
        env,
        "INSERT INTO checks SELECT requests<=350 FROM limits WHERE id=?",
        daily,
      ),
      end(env),
      sql(
        env,
        "INSERT INTO tickets(id,owner,secret,category,album,media,status,created,updated) VALUES(?,?,?,?,?,?,'open',?,?)",
        id,
        owner,
        secret ? await hash(secret) : null,
        a.category,
        album,
        a.media || null,
        at,
        at,
      ),
      sql(
        env,
        "INSERT INTO messages(ticket,staff,body,at) VALUES(?,0,?,?)",
        id,
        a.text,
        at,
      ),
      audit(env, owner, "case.open", id, a.category),
    ]);
  } catch (error) {
    if (error instanceof Error && error.message.includes("stale")) {
      if (
        await sql(
          env,
          "SELECT 1 FROM limits WHERE id=? AND requests>=350",
          daily,
        ).first()
      ) {
        c.header(
          "Retry-After",
          String(Math.max(1, Math.ceil((dayEnd - at) / 1000))),
        );
        check(
          false,
          "The daily request limit has been reached. Please try again tomorrow.",
          429,
        );
      }
    }
    throw error;
  }
  return c.json({ id, secret });
}
ops.post("/support/create", (c) => submit(c, "public"));
ops.post("/me/tickets", (c) => submit(c, "owner"));
ops.post("/g/:album/:mode/report", (c) => submit(c, "guest"));
ops.get("/me/tickets", async (c) => {
  const before = c.req.query("before");
  const cursor = before ? uid.parse(before) : null;
  const q = await sql(
    c.env,
    ticketSelect +
      "WHERE owner=?" +
      (cursor
        ? " AND (updated,id)<(SELECT updated,id FROM tickets WHERE owner=? AND id=?)"
        : "") +
      " ORDER BY updated DESC,id DESC LIMIT 26",
    c.var.owner,
    ...(cursor ? [c.var.owner, cursor] : []),
  ).all<{ id: string }>();
  return c.json({
    items: q.results.slice(0, 25),
    next: q.results.length > 25 ? q.results[24].id : null,
  });
});
const access = z.object({ id: uid.optional(), secret: code.optional() });
async function thread(c: Ctx, staff: boolean, anonymous: boolean) {
  const a = await body(
    c,
    access
      .extend({
        text: msg.optional(),
        version: z.int().positive().optional(),
        close: z.boolean().optional(),
      })
      .strict(),
  );
  if (staff) await operator(c, ["support", "safety", "finance"]);
  if (anonymous) await rate(c, "case-code", 30, 600);
  const env = c.env;
  const t = await sql(
    env,
    ticketSelect +
      (anonymous
        ? "WHERE secret=?"
        : staff
          ? "WHERE id=?"
          : "WHERE id=? AND owner=?"),
    ...(anonymous
      ? [await hash(code.parse(a.secret))]
      : [uid.parse(a.id), ...(staff ? [] : [c.var.owner])]),
  ).first<{ id: string; status: string; version: number; category: string }>();
  check(t, "Request unavailable.", 404);
  if (staff) {
    const { role } =
      (await sql(
        env,
        "SELECT role FROM staff WHERE owner=?",
        c.var.owner,
      ).first<{ role: Role }>()) || {};
    check(
      role === "admin" ||
        role === "support" ||
        (role === "finance" && ["Refund", "Billing"].includes(t.category)) ||
        (role === "safety" &&
          ["Report abuse", "Copyright", "Appeal"].includes(t.category)),
      "Restricted category.",
      403,
    );
  }
  if (a.text || a.close) {
    check(a.version && (!a.close || staff || t.status !== "closed"));
    await rate(c, "thread", 18, 3600, t.id);
    const status = a.close ? "closed" : staff ? "answered" : "open",
      at = Date.now();
    await env.DB.batch([
      sql(
        env,
        "UPDATE tickets SET version=version+1,status=?,updated=? WHERE id=? AND version=? AND version<100",
        status,
        at,
        t.id,
        a.version,
      ),
      assertion(env),
      end(env),
      ...(a.text
        ? [
            sql(
              env,
              "INSERT INTO messages(ticket,staff,body,at) VALUES(?,?,?,?)",
              t.id,
              +staff,
              a.text,
              at,
            ),
          ]
        : []),
      audit(
        env,
        anonymous ? null : c.var.owner,
        (staff ? "staff." : "case.") + status,
        t.id,
      ),
    ]);
  } else if (staff)
    await audit(env, c.var.owner, "staff.case.read", t.id).run();
  const [items, messages] = await env.DB.batch([
    sql(env, ticketSelect + "WHERE id=?", t.id),
    sql(
      env,
      "SELECT staff,body,at FROM messages WHERE ticket=? ORDER BY id",
      t.id,
    ),
  ]);
  return c.json({ ticket: items.results[0], messages: messages.results });
}
ops.post("/me/tickets/reply", (c) => thread(c, false, false));
ops.post("/support/thread", (c) => thread(c, false, true));
ops.post("/me/admin/thread", (c) => thread(c, true, false));
// Never include a target identifier, device fingerprint, support conversation
// or internal operator action in the personal timeline.
const securityEvents: Record<string, string> = {
  "session.started": "Signed in",
  "passkey.added": "Passkey added",
  "passkey.removed": "Passkey removed",
  "access.recovered": "Account recovered",
  "session.removed": "Session signed out",
  "sessions.revoke": "Sign out of other sessions requested",
  "recovery.rotate": "Recovery code created",
  "account.export": "Account data export requested",
  "invitations.invalidated": "Album links invalidated",
};
ops.get("/me/access", async (c) => {
  fresh(c);
  const [s, p, events] = await c.env.DB.batch<Record<string, unknown>>([
    sql(
      c.env,
      "SELECT id,createdAt,expiresAt FROM session WHERE userId=? AND expiresAt>? ORDER BY createdAt DESC LIMIT 50",
      c.var.owner,
      Date.now(),
    ),
    sql(
      c.env,
      "SELECT id,backedUp,deviceType,createdAt FROM passkey WHERE userId=? ORDER BY createdAt DESC",
      c.var.owner,
    ),
    sql(
      c.env,
      "SELECT at,action FROM audit WHERE actor=? AND action IN (SELECT value FROM json_each(?)) ORDER BY seq DESC LIMIT 20",
      c.var.owner,
      JSON.stringify(Object.keys(securityEvents)),
    ),
  ]);
  return c.json({
    recent: events.results.map((e) => ({
      at: e.at,
      action: securityEvents[String(e.action)],
    })),
    sessions: s.results.map((s) => ({
      ...s,
      current: s.id === c.var.sessionId,
    })),
    keys: p.results,
  });
});
ops.post("/me/sessions/remove", async (c) => {
  fresh(c);
  const { kind, id } = await body(
    c,
    z.object({ kind: z.enum(["passkey", "session"]), id: label(160) }),
  );
  const owner = c.var.owner;
  const job =
    kind === "session"
      ? sql(
          c.env,
          "DELETE FROM session WHERE id=? AND userId=? AND id<>?",
          id,
          owner,
          c.var.sessionId,
        )
      : sql(
          c.env,
          "DELETE FROM passkey WHERE id=? AND userId=? AND (SELECT count(*) FROM passkey WHERE userId=?)>1",
          id,
          owner,
          owner,
        );
  await c.env.DB.batch([
    job,
    assertion(c.env),
    end(c.env),
    ...(kind === "passkey"
      ? [sql(c.env, "DELETE FROM session WHERE userId=?", owner)]
      : []),
    audit(c.env, owner, kind + ".removed"),
  ]);
  return c.json({ ok: true });
});
ops.post("/me/export", async (c) => {
  fresh(c);
  const owner = c.var.owner;
  const { cursor } = await body(
    c,
    z
      .object({
        cursor: z
          .string()
          .regex(/^\d{13}\.\d{1,7}\.[0-9a-f]{64}$/)
          .optional(),
      })
      .strict(),
  );
  const sign = (stamp: number, index: number) =>
    createHmac("sha256", c.env.BETTER_AUTH_SECRET)
      .update(
        JSON.stringify([
          "account-export",
          owner,
          c.var.sessionId,
          stamp,
          index,
        ]),
      )
      .digest();
  let q = 0,
    started = Date.now();
  if (cursor) {
    const [at, page, mac] = cursor.split(".");
    started = Number(at);
    q = Number(page);
    check(
      q > 0 &&
        started > Date.now() - 600000 &&
        timingSafeEqual(sign(started, q), Buffer.from(mac, "hex")),
      "Restart this export in the original session.",
      403,
    );
  } else {
    await rate(c, "data-export", 6, 3600, owner);
  }
  const queries = {
    account:
      "SELECT id,name,createdAt,updatedAt,theme,grid,fileCount,reserved,restricted FROM user WHERE id=? AND createdAt<=?",
    requests:
      "SELECT t.id,t.category,t.status,t.album,t.media,m.body,m.at,m.staff FROM messages m JOIN tickets t ON t.id=m.ticket WHERE owner=? AND m.at<=? ORDER BY m.id",
    plans:
      "SELECT id,sku,created,status,until,cancel FROM orders WHERE owner=? AND created<=? ORDER BY created,id",
    payments:
      "SELECT p.* FROM payments p JOIN orders o ON p.orderId=o.id WHERE o.owner=? AND p.at<=? ORDER BY p.at,p.id",
    security:
      "SELECT action,at FROM audit WHERE actor=? AND at<=? AND action NOT LIKE 'staff.%' ORDER BY seq",
  };
  const groups = await c.env.DB.batch(
    Object.values(queries).map((qry) =>
      sql(c.env, qry + " LIMIT 101 OFFSET ?", owner, started, q * 100),
    ),
  );
  if (!q) await audit(c.env, owner, "account.export").run();
  return c.json({
    data: Object.fromEntries(
      Object.keys(queries).map((name, i) => [
        name,
        groups[i].results.slice(0, 100),
      ]),
    ),
    next: groups.some((g) => g.results.length > 100)
      ? [started, q + 1, sign(started, q + 1).toString("hex")].join(".")
      : null,
  });
});
const views = {
  users: {
    roles: ["support", "safety", "finance"],
    fields: "id,createdAt,reserved,fileCount,restricted",
    table: "user",
    sort: "createdAt DESC,id",
    filter: ["id"],
  },
  albums: {
    roles: ["safety", "support"],
    fields: "id,owner,reserved,restricted,uploadsPaused,review",
    table: "albums",
    sort: "reserved DESC,id",
    filter: ["id", "owner"],
  },
  cases: {
    roles: ["support", "safety", "finance"],
    fields: "id,owner,category,album,media,status,version,updated",
    table: "tickets",
    sort: "status='open' DESC,updated DESC,id",
    filter: ["id", "owner", "album", "media", "status"],
  },
  orders: {
    roles: ["finance"],
    fields:
      "id,owner,sku,created,status,until,active,cancel,failures,closed,checked",
    table: "orders",
    sort: "created DESC,id",
    filter: ["id", "owner", "status"],
  },
  payments: {
    roles: ["finance"],
    fields: "id,orderId,at,amount,refunded,status,dispute",
    table: "payments",
    sort: "at DESC,id",
    filter: ["id", "orderId", "status"],
  },
  audit: {
    roles: [],
    fields: "seq,at,actor,action,target,reason",
    table: "audit",
    sort: "seq DESC",
    filter: ["actor", "action", "target"],
  },
  storage: {
    roles: [],
    fields: "id,owner,album,state,size,retries,mirrored,mirrorAfter",
    table: "media",
    sort: "retries DESC,id",
    filter: ["id", "album", "owner"],
  },
  holds: {
    roles: ["safety"],
    fields: "id,owner,album,size,state",
    table: "media",
    sort: "id",
    filter: ["id", "owner", "album"],
  },
  alerts: {
    roles: ["safety"],
    fields: "kind,window,total",
    table: "incidents",
    sort: "window DESC,kind",
    filter: ["kind"],
  },
} satisfies Record<
  string,
  {
    roles: Role[];
    fields: string;
    table: string;
    sort: string;
    filter: string[];
  }
>;
ops.get("/me/admin", async (c) => {
  const role = await operator(c, ["support", "safety", "finance"]);
  await rate(c, "dashboard", 60, 60, c.var.owner);
  const env = c.env;
  const [cap, health, flags, counts] = await env.DB.batch([
    sql(
      env,
      "SELECT originals,previews,COALESCE((SELECT SUM(bytes) FROM commitments),0) committed FROM capacity",
    ),
    sql(
      env,
      "SELECT completed,failures,(SELECT count(*) FROM media WHERE retries>=3) AS blocked FROM maintenance",
    ),
    sql(env, "SELECT * FROM controls"),
    sql(
      env,
      "SELECT (SELECT count(*) FROM user) AS accounts,(SELECT count(*) FROM albums) AS albums,(SELECT count(*) FROM tickets WHERE status='open') AS cases,(SELECT count(*) FROM orders WHERE active=1 AND closed=0) AS plans,(SELECT count(*) FROM payments WHERE status='disputed') AS disputes,(SELECT count(*) FROM orders WHERE closed=0 AND failures>=3) AS errors",
    ),
  ]);
  await audit(env, c.var.owner, "staff.overview").run();
  return c.json({
    role,
    mode: env.BILLING_MODE || "off",
    views: Object.entries(views)
      .filter(([, x]) => role === "admin" || (x.roles as Role[]).includes(role))
      .map(([k]) => k),
    capacity: cap.results[0],
    health: health.results[0],
    controls: flags.results[0],
    counts: counts.results[0],
  });
});
ops.post("/me/admin/list", async (c) => {
  const a = await body(
    c,
    z.object({
      view: z.enum([
        "users",
        "albums",
        "cases",
        "orders",
        "payments",
        "audit",
        "alerts",
        "storage",
        "holds",
      ]),
      search: z.string().trim().max(120),
      offset: z.int().min(0).max(1000000),
    }),
  );
  const v = views[a.view],
    role = await operator(c, v.roles);
  await rate(c, "staff-list", 60, 60, c.var.owner);
  const these =
    a.view === "storage"
      ? "retries>=3"
      : a.view === "holds"
        ? "quarantined=1 AND state='ready'"
        : a.view !== "cases"
          ? "1"
          : role === "safety"
            ? "category IN ('Report abuse','Copyright','Appeal')"
            : role === "finance"
              ? "category IN ('Billing','Refund')"
              : "1";
  const filter = a.search
    ? " AND (" + v.filter.map((k) => k + "=?").join(" OR ") + ")"
    : "";
  const result = await sql(
    c.env,
    "SELECT " +
      v.fields +
      " FROM " +
      v.table +
      " WHERE " +
      these +
      filter +
      " ORDER BY " +
      v.sort +
      " LIMIT 21 OFFSET ?",
    ...(a.search ? v.filter.map(() => a.search) : []),
    a.offset,
  ).all();
  await audit(c.env, c.var.owner, "staff.read." + a.view).run();
  return c.json({
    rows: result.results.slice(0, 20),
    more: result.results.length > 20,
  });
});
ops.post("/me/admin/change", async (c) => {
  const a = await body(
    c,
    z
      .object({
        action: z.enum([
          "restrict",
          "release",
          "freeze",
          "unfreeze",
          "revoke",
          "signout",
          "quarantine",
          "clear-hold",
          "retry",
          "registration",
          "uploads",
          "sharing",
          "checkout",
        ]),
        id: uid.optional(),
        reason: label(180).min(6),
        revision: z.int().nonnegative().optional(),
        value: z.boolean().optional(),
      })
      .strict(),
  );
  const env = c.env,
    op = a.action;
  await operator(c, ["safety"]);
  const id = a.id || "";
  check(id !== c.var.owner);
  const jobs: D1PreparedStatement[] = [];
  if (["uploads", "registration", "sharing", "checkout"].includes(op)) {
    await operator(c);
    check(a.revision !== undefined && a.value !== undefined);
    jobs.push(
      sql(
        env,
        "UPDATE controls SET " +
          op +
          "=?,revision=revision+1 WHERE id=1 AND revision=? AND " +
          op +
          "<>?",
        +a.value,
        a.revision,
        +a.value,
      ),
      assertion(env),
    );
  } else if (op === "quarantine" || op === "clear-hold") {
    const put = op === "quarantine";
    const where =
      " FROM media WHERE id=? AND owner<>? AND state='ready' AND EXISTS(SELECT 1 FROM tickets WHERE media=media.id AND album=media.album)";
    if (put)
      jobs.push(
        sql(
          env,
          "INSERT INTO safety_holds(owner,digest,at) SELECT owner,digest,?" +
            where,
          Date.now(),
          id,
          c.var.owner,
        ),
        assertion(env),
      );
    else
      jobs.push(
        sql(
          env,
          "DELETE FROM safety_holds WHERE (owner,digest) IN (SELECT owner,digest FROM media WHERE id=? AND owner<>? AND state='ready')",
          id,
          c.var.owner,
        ),
        assertion(env),
      );
  } else if (op === "retry") {
    await operator(c);
    await rate(c, "repair-retry", 5, 3600, c.var.owner);
    jobs.push(
      sql(
        env,
        "UPDATE media SET expiry=CASE WHEN state='purge' THEN 0 ELSE expiry END,mirrorAfter=0 WHERE id=? AND retries>=3 AND lease<? AND state IN ('ready','purge')",
        id,
        Date.now(),
      ),
      assertion(env),
    );
  } else if (["restrict", "release", "signout"].includes(op)) {
    jobs.push(
      sql(
        env,
        "INSERT INTO checks SELECT EXISTS(SELECT 1 FROM user WHERE id=? AND NOT EXISTS(SELECT 1 FROM staff WHERE owner=?))",
        id,
        id,
      ),
    );
    if (op !== "signout")
      jobs.push(
        sql(
          env,
          "UPDATE user SET restricted=? WHERE id=? AND restricted<>?",
          +(op === "restrict"),
          id,
          +(op === "restrict"),
        ),
        assertion(env),
      );
    jobs.push(sql(env, "DELETE FROM session WHERE userId=?", id));
  } else {
    jobs.push(
      sql(
        env,
        "UPDATE albums SET epoch=?,version=version+1" +
          (op === "revoke" ? "" : ",restricted=" + (op === "freeze" ? 1 : 0)) +
          " WHERE id=? AND owner<>?" +
          (op === "revoke"
            ? ""
            : " AND restricted=" + (op === "freeze" ? 0 : 1)),
        random(),
        id,
        c.var.owner,
      ),
      assertion(env),
    );
  }
  await env.DB.batch([
    ...jobs,
    end(env),
    audit(
      env,
      c.var.owner,
      "staff." + op + (a.value === undefined ? "" : a.value ? ".on" : ".off"),
      id || null,
      a.reason,
    ),
  ]);
  return c.json({ ok: true });
});
