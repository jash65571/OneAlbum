import { collect } from "./files";
import { samples } from "../components/data";
import { Hono } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import { drizzle } from "drizzle-orm/d1";
import { and, eq, isNull, sql as expression } from "drizzle-orm";
import { z } from "zod";
import { albums, circles, user } from "./schema";
import {
  sql,
  check,
  random,
  changed,
  hash,
  stale,
  body,
  label,
  uid,
  rate,
  type Bindings,
  type Ctx,
  type Guest,
} from "./common";

const hex = z.string().regex(/^#[0-9a-f]{6}$/i),
  finish = z.union([hex, z.tuple([hex, hex]), z.int().min(0).max(6)]);
const shape = z.enum([
  "Classic",
  "Heart",
  "Travel",
  "Camera",
  "Birthday",
  "Ticket",
  "Cat",
  "Bloom",
]);
const albumInput = z.object({
  id: uid,
  name: label(80),
  type: label(40),
  date: z.iso.date(),
  place: z.string().max(80).optional(),
  circle: z.union([uid, z.literal("")]).optional(),
  cover: uid.optional(),
  cloth: finish.optional(),
  print: z.int().min(0).max(3).optional(),
  version: z.int().positive().optional(),
});
const circleInput = z.object({
  id: uid,
  name: label(80),
  color: finish.optional(),
  version: z.int().positive().optional(),
});
const list = z.array(uid).max(10000);
const profile = z.object({
  name: z.string().trim().max(60).optional(),
  theme: z.enum(["dark", "light"]).optional(),
  grid: z.enum(["large", "tight"]).optional(),
});
const role = z.enum(["view", "upload"]);
const accessSchema = z.object({ id: uid, role });
const statusFields =
  "id,name,type,album,by,size,source,date,trashedAt,favorite,info,mirrored,playable,failed,edits,note,digest,held,quarantined";
const withoutNull = <T extends object>(row: T) =>
  Object.fromEntries(Object.entries(row).filter(([, x]) => x !== null));
const verify = (c: Ctx, q: string, ...args: (string | number | null)[]) =>
  sql(c.env, "INSERT INTO checks SELECT (" + q + ")", ...args);
const end = (c: Ctx) => sql(c.env, "DELETE FROM checks");
const pageSize = 300;
export const library = new Hono<Bindings>();
library.post("/me/sample", async (c) => {
  const { sample } = await body(c, z.object({ sample: z.string() }));
  const book = samples.find((x) => x.id === sample);
  check(book);
  const id = random(),
    owner = c.var.owner;
  await sql(
    c.env,
    "INSERT INTO albums(id,owner,name,date,type,epoch,sampleRef) VALUES(?,?,?,?,?,?,?) ON CONFLICT(owner,sampleRef) DO NOTHING",
    id,
    owner,
    book.name,
    book.date,
    book.type,
    random(),
    sample,
  ).run();
  return c.json(
    await sql(
      c.env,
      "SELECT id FROM albums WHERE owner=? AND sampleRef=?",
      owner,
      sample,
    ).first(),
  );
});
library.post("/me/import-circle", async (c) => {
  const { id, name, color } = await body(c, circleInput);
  const owner = c.var.owner;
  const prev = await sql(
    c.env,
    "SELECT id FROM circles WHERE owner=? AND legacy=?",
    owner,
    id,
  ).first();
  if (prev) return c.json(prev);
  const exists = await sql(
    c.env,
    "SELECT 1 FROM circles WHERE owner=? AND name=?",
    owner,
    name,
  ).first();
  const result = await sql(
    c.env,
    "INSERT INTO circles(id,owner,name,color,legacy) VALUES(?,?,?,?,?) RETURNING id",
    random(),
    owner,
    exists ? name.slice(0, 60) + " (import " + id.slice(0, 6) + ")" : name,
    JSON.stringify(color ?? null),
    id,
  ).first();
  return c.json(result);
});
library.post("/me/import-album", async (c) => {
  const a = await body(
    c,
    albumInput.extend({
      shape: shape.optional(),
      uploadsPaused: z.boolean().optional(),
      review: z.boolean().optional(),
      host: z.string().trim().max(36).optional(),
    }),
  );
  const owner = c.var.owner;
  const previous = await sql(
    c.env,
    "SELECT id,imported FROM albums WHERE owner=? AND legacy=?",
    owner,
    a.id,
  ).first();
  if (previous) return c.json(previous);
  if (a.circle)
    check(
      await sql(
        c.env,
        "SELECT 1 FROM circles WHERE owner=? AND id=?",
        owner,
        a.circle,
      ).first(),
    );
  const row = await sql(
    c.env,
    `INSERT INTO albums(id,owner,name,date,type,circle,cloth,print,place,shape,uploadsPaused,epoch,legacy,review,host,imported)
 VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1) RETURNING id,imported`,
    random(),
    owner,
    a.name,
    a.date,
    a.type,
    a.circle || null,
    JSON.stringify(a.cloth ?? null),
    a.print ?? null,
    a.place || null,
    a.shape || null,
    a.uploadsPaused ? 1 : 0,
    random(),
    a.id,
    +!!a.review,
    a.host || "",
  ).first();
  return c.json(row);
});
library.post("/me/import-finish", async (c) => {
  const { id, cover, trashedAt } = await body(
    c,
    z.object({
      id: uid,
      cover: uid.optional(),
      trashedAt: z.int().positive().optional(),
    }),
  );
  if (cover)
    check(
      await sql(
        c.env,
        "SELECT 1 FROM media WHERE id=? AND album=? AND owner=? AND state='ready'",
        cover,
        id,
        c.var.owner,
      ).first(),
    );
  const result = await sql(
    c.env,
    "UPDATE albums SET imported=2,cover=?,trashedAt=?,version=version+1 WHERE owner=? AND id=? AND imported=1 AND version=1 AND trashedAt IS NULL",
    cover ?? null,
    trashedAt ?? null,
    c.var.owner,
    id,
  ).run();
  if (!result.meta.changes)
    check(
      await sql(
        c.env,
        "SELECT 1 FROM albums WHERE id=? AND owner=? AND imported=2",
        id,
        c.var.owner,
      ).first(),
      stale,
      409,
    );
  return c.json({ ok: true });
});
async function mediaPage(
  c: Ctx,
  guest?: Guest,
  since?: number,
): Promise<{
  media: Record<string, unknown>[];
  next: unknown;
  delta?: boolean;
}> {
  const after = c.req.query("after") || "";
  if (after) uid.parse(after);
  const rows =
    since !== undefined && !guest
      ? await sql(
          c.env,
          "SELECT " +
            statusFields +
            " FROM media WHERE owner=? AND state='ready' AND touched>? LIMIT ?",
          c.var.owner,
          since,
          pageSize,
        ).all()
      : await sql(
          c.env,
          "SELECT " +
            statusFields +
            " FROM media WHERE " +
            (guest
              ? "album=? AND held=0 AND quarantined=0 AND trashedAt IS NULL"
              : "owner=?") +
            " AND state='ready' AND id>? ORDER BY id LIMIT ?",
          guest?.id || c.var.owner,
          after,
          pageSize,
        ).all();
  if (since !== undefined && rows.results.length >= pageSize)
    return mediaPage(c);
  return {
    delta: since !== undefined || undefined,
    media: rows.results.map((r) =>
      guest
        ? {
            id: r.id,
            album: r.album,
            type: r.type,
            size: r.size,
            date: r.date,
            by: r.by,
            name: r.name,
            playable: !!r.playable,
            failed: !!r.failed,
          }
        : {
            ...withoutNull(r),
            info: r.info ? JSON.parse(String(r.info)) : undefined,
            favorite: Boolean(r.favorite),
            held: !!r.held,
            quarantined: !!r.quarantined,
            mirrored: r.mirrored === 1,
            playable: !!r.playable,
            failed: !!r.failed,
          },
    ),
    next: rows.results.length === pageSize ? rows.results.at(-1)!.id : null,
  };
}
library.get("/me/library", async (c) => {
  const id = c.var.owner,
    db = drizzle(c.env.DB);
  const p = await db
    .select({
      id: user.id,
      name: user.name,
      grid: user.grid,
      theme: user.theme,
      revision: user.revision,
      lastRemoval: expression<number>`lastRemoval`,
      reserved: user.reserved,
      recovery: expression<number>`recovery IS NOT NULL`,
      likes: user.sampleLikes,
    })
    .from(user)
    .where(eq(user.id, id))
    .get();
  check(p, "Sign in to open your library.", 401);
  if (c.req.query("since") === id + "." + p.revision)
    return c.json({ unchanged: true });
  if (c.req.query("after")) return c.json(await mediaPage(c));
  const stamp = c.req.query("since");
  const rev = Number(stamp?.slice(id.length + 1));
  const since =
    c.req.query("delta") === "1" &&
    stamp === id + "." + rev &&
    Number.isSafeInteger(rev) &&
    rev >= p.lastRemoval &&
    rev < p.revision
      ? rev
      : undefined;
  const [books, groups, files, pending, plan] = await Promise.all([
    db.select().from(albums).where(eq(albums.owner, id)),
    db.select().from(circles).where(eq(circles.owner, id)),
    mediaPage(c, undefined, since),
    sql(
      c.env,
      "SELECT m.id,m.name,m.size,a.name AS album FROM media m JOIN albums a ON a.id=m.album WHERE m.owner=? AND m.state='pending' ORDER BY m.id LIMIT 20",
      id,
    ).all(),
    sql(
      c.env,
      "SELECT sku,total,book,album,until FROM current_plans WHERE owner=?",
      id,
    ).first(),
  ]);
  return c.json({
    profile: {
      ...p,
      plan,
      restricted: c.var.restricted,
      pending: pending.results,
      likes: JSON.parse(p.likes),
    },
    albums: books.map(({ epoch, owner, ...a }) => withoutNull(a)),
    circles: groups.map(({ owner, ...g }) => withoutNull(g)),
    ...files,
  });
});
library.post("/me/preferences", async (c) => {
  const settings = await body(c, profile);
  await drizzle(c.env.DB)
    .update(user)
    .set({
      ...settings,
      revision: expression`revision+1`,
      updatedAt: new Date(),
    })
    .where(eq(user.id, c.var.owner));
  return c.json({ ok: true });
});
library.post("/me/album", async (c) => {
  const { version, id, ...a } = await body(c, albumInput),
    owner = c.var.owner;
  const db = drizzle(c.env.DB);
  const vals = {
    ...a,
    circle: a.circle || null,
    cover: a.cover ?? null,
    cloth: a.cloth ?? null,
    print: a.print ?? null,
    place: a.place || null,
  };
  if (a.circle)
    check(
      await db
        .select({ id: circles.id })
        .from(circles)
        .where(and(eq(circles.id, a.circle), eq(circles.owner, owner)))
        .get(),
      stale,
      409,
    );
  if (a.cover)
    check(
      await sql(
        c.env,
        "SELECT 1 FROM media WHERE id=? AND album=? AND owner=? AND state='ready' AND trashedAt IS NULL",
        a.cover,
        id,
        owner,
      ).first(),
      stale,
      409,
    );
  if (version) {
    changed(
      await db
        .update(albums)
        .set({ ...vals, version: version + 1 })
        .where(
          and(
            eq(albums.owner, owner),
            eq(albums.id, id),
            eq(albums.version, version),
            isNull(albums.trashedAt),
          ),
        )
        .run(),
    );
  } else {
    check(!a.cover, stale, 409);
    await db.insert(albums).values({ id, ...vals, owner, epoch: random() });
  }
  return c.json({ version: (version || 0) + 1 });
});
library.post("/me/guest-access", async (c) => {
  const { id, enabled } = await body(
    c,
    z.object({ id: uid, enabled: z.boolean() }),
  );
  changed(
    await sql(
      c.env,
      "UPDATE albums SET uploadsPaused=? WHERE owner=? AND id=? AND trashedAt IS NULL",
      +!enabled,
      c.var.owner,
      id,
    ).run(),
  );
  return c.json({ ok: true });
});
library.post("/me/circle", async (c) => {
  const { circle, previous, chosen } = await body(
    c,
    z.object({ circle: circleInput, previous: list, chosen: list }),
  );
  const { id, name, color, version } = circle,
    owner = c.var.owner;
  const inc = chosen.filter((v) => !previous.includes(v)),
    out = previous.filter((v) => !chosen.includes(v));
  const write = version
    ? sql(
        c.env,
        "UPDATE circles SET name=?,color=?,version=version+1 WHERE id=? AND owner=? AND version=?",
        name,
        JSON.stringify(color ?? null),
        id,
        owner,
        version,
      )
    : sql(
        c.env,
        "INSERT INTO circles(id,name,color,owner) VALUES(?,?,?,?)",
        id,
        name,
        JSON.stringify(color ?? null),
        owner,
      );
  const set = (ids: string[], adding: boolean) => [
    sql(
      c.env,
      "UPDATE albums SET circle=?,version=version+1 WHERE owner=? AND trashedAt IS NULL AND id IN (SELECT value FROM json_each(?))" +
        (adding ? "" : " AND circle=?"),
      adding ? id : null,
      owner,
      JSON.stringify(ids),
      ...(adding ? [] : [id]),
    ),
    verify(c, "changes()=?", ids.length),
  ];
  await c.env.DB.batch([
    write,
    verify(c, "changes()=1"),
    ...set(out, false),
    ...set(inc, true),
    end(c),
  ]);
  return c.json({ ok: true });
});
library.post("/me/remove-circle", async (c) => {
  const { id } = await body(c, z.object({ id: uid }));
  const owner = c.var.owner;
  await c.env.DB.batch([
    sql(
      c.env,
      "UPDATE albums SET circle=NULL,version=version+1 WHERE circle=? AND owner=?",
      id,
      owner,
    ),
    sql(c.env, "DELETE FROM circles WHERE owner=? AND id=?", owner, id),
    verify(c, "changes()=1"),
    end(c),
  ]);
  return c.json({ ok: true });
});
library.post("/me/review", async (c) => {
  const { id, enabled } = await body(
    c,
    z.object({ id: uid, enabled: z.boolean() }),
  );
  changed(
    await sql(
      c.env,
      "UPDATE albums SET review=?,version=version+1 WHERE owner=? AND id=? AND sampleRef IS NULL AND trashedAt IS NULL",
      +enabled,
      c.var.owner,
      id,
    ).run(),
  );
  return c.json({ ok: true });
});
library.post("/me/approve", async (c) => {
  const { id, ids } = await body(c, z.object({ id: uid, ids: list.min(1) }));
  await c.env.DB.batch([
    sql(
      c.env,
      `UPDATE media SET held=0,edits=edits+1
      WHERE owner=? AND album=? AND state='ready' AND source='guest' AND held=1 AND trashedAt IS NULL
      AND id IN (SELECT value FROM json_each(?)) AND EXISTS (SELECT 1 FROM albums WHERE id=? AND owner=? AND trashedAt IS NULL)`,
      c.var.owner,
      id,
      JSON.stringify(ids),
      id,
      c.var.owner,
    ),
    verify(c, "changes()=?", ids.length),
    end(c),
  ]);
  return c.json({ ok: true });
});
library.post("/me/details", async (c) => {
  const { id, note, edits } = await body(
    c,
    z.object({
      id: uid,
      note: z
        .string()
        .trim()
        .max(400)
        .regex(/^[^\u0000-\u001f\u007f]*$/),
      edits: z.int().nonnegative(),
    }),
  );
  changed(
    await sql(
      c.env,
      "UPDATE media SET note=?,edits=edits+1 WHERE id=? AND owner=? AND edits=? AND state='ready' AND trashedAt IS NULL AND EXISTS (SELECT 1 FROM albums WHERE id=media.album AND trashedAt IS NULL)",
      note,
      id,
      c.var.owner,
      edits,
    ).run(),
  );
  return c.json({ ok: true });
});
library.post("/me/favorites", async (c) => {
  const { ids, samples, value } = await body(
    c,
    z.object({
      ids: list,
      samples: z
        .array(
          z
            .string()
            .regex(
              /^(?:como|vows|coast|lisbon)\d{1,2}$|^(?:fireworks|confetti|lake)$/,
            ),
        )
        .max(100),
      value: z.boolean(),
    }),
  );
  const owner = c.var.owner;
  const ops = [
    sql(
      c.env,
      "UPDATE media SET favorite=? WHERE owner=? AND state='ready' AND trashedAt IS NULL AND id IN (SELECT value FROM json_each(?)) AND album IN (SELECT id FROM albums WHERE owner=? AND trashedAt IS NULL)",
      +value,
      owner,
      JSON.stringify(ids),
      owner,
    ),
    verify(c, "changes()=?", ids.length),
  ];
  if (samples.length)
    ops.push(
      sql(
        c.env,
        "UPDATE user SET revision=revision+1,sampleLikes=(SELECT json_group_array(value) FROM (SELECT value FROM json_each(sampleLikes) " +
          (value ? "UNION" : "EXCEPT") +
          " SELECT value FROM json_each(?))) WHERE id=?",
        JSON.stringify(samples),
        owner,
      ),
    );
  await c.env.DB.batch([...ops, end(c)]);
  return c.json({ ok: true });
});
const targets = z
  .array(z.object({ id: uid, trashedAt: z.int().positive().optional() }))
  .max(10000);
library.post("/me/files", async (c) => {
  const { action, books, files } = await body(
    c,
    z.object({
      action: z.enum(["trash", "restore", "purge"]),
      books: targets,
      files: targets,
    }),
  );
  const owner = c.var.owner,
    now = Date.now(),
    purge = action === "purge",
    trash = action === "trash";
  check(
    books.length + files.length > 0 &&
      [...books, ...files].every((x) => Boolean(x.trashedAt) !== trash),
    stale,
    409,
  );
  const b = JSON.stringify(books.map((a) => [a.id, a.trashedAt ?? null])),
    f = JSON.stringify(files.map((a) => [a.id, a.trashedAt ?? null]));
  const match =
    "(id,coalesce(trashedAt,0)) IN (SELECT json_extract(value,'$[0]'),coalesce(json_extract(value,'$[1]'),0) FROM json_each(?))";
  const bookIds = "(SELECT json_extract(value,'$[0]') FROM json_each(?))";
  const queries = [
    sql(
      c.env,
      "UPDATE media SET " +
        (purge
          ? "state='purge',expiry=0"
          : "trashedAt=" + (trash ? now : "NULL")) +
        " WHERE owner=? AND state='ready' AND " +
        match +
        " AND album IN (SELECT id FROM albums WHERE owner=? AND trashedAt IS NULL) AND album NOT IN " +
        bookIds,
      owner,
      f,
      owner,
      b,
    ),
    verify(c, "changes()=?", files.length),
  ];
  if (purge)
    queries.push(
      sql(
        c.env,
        "UPDATE albums SET cover=NULL,version=version+1 WHERE owner=? AND cover IN " +
          bookIds,
        owner,
        f,
      ),
      sql(
        c.env,
        "UPDATE media SET state='purge',expiry=0 WHERE owner=? AND album IN " +
          bookIds,
        owner,
        b,
      ),
    );
  queries.push(
    sql(
      c.env,
      (purge
        ? "DELETE FROM albums"
        : "UPDATE albums SET version=version+1,trashedAt=" +
          (trash ? now : "NULL") +
          (trash ? ",epoch=lower(hex(randomblob(16)))" : "")) +
        " WHERE owner=? AND " +
        match,
      owner,
      b,
    ),
    verify(c, "changes()=?", books.length),
    end(c),
  );
  await c.env.DB.batch(queries);
  if (purge) c.executionCtx.waitUntil(collect(c.env, owner));
  return c.json({ when: now });
});
// Capability URL fragments never enter access logs, analytics or referrers.
// Each cookie is scoped to one album and role. Revocation also covers open tabs.
async function capability(
  c: Ctx,
  id: string,
  epoch: string,
  scope: string,
  expiry: number,
  token?: string,
) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(c.env.BETTER_AUTH_SECRET),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
  const data = new TextEncoder().encode(
    ["albumdays/invite/v1", id, epoch, scope, expiry].join(":"),
  );
  if (token !== undefined)
    return crypto.subtle.verify(
      "HMAC",
      key,
      Buffer.from(token, "base64url"),
      data,
    );
  return (
    expiry +
    "." +
    Buffer.from(await crypto.subtle.sign("HMAC", key, data)).toString(
      "base64url",
    )
  );
}
library.post("/me/invite", async (c) => {
  const { id, reset } = await body(
    c,
    z.object({ id: uid, reset: z.boolean().optional() }),
  );
  if (reset)
    changed(
      await sql(
        c.env,
        "UPDATE albums SET epoch=? WHERE owner=? AND id=? AND trashedAt IS NULL",
        random(),
        c.var.owner,
        id,
      ).run(),
    );
  const a = await sql(
    c.env,
    "SELECT epoch,host,shape FROM albums WHERE id=? AND owner=? AND trashedAt IS NULL AND restricted=0 AND EXISTS(SELECT 1 FROM controls WHERE sharing=1)",
    id,
    c.var.owner,
  ).first<{ epoch: string; host: string; shape: string }>();
  check(a, stale, 409);
  const expires = Date.now() + 90 * 86400000;
  return c.json({
    expires,
    host: a.host,
    shape: a.shape,
    view: await capability(c, id, a.epoch, "view", expires),
    upload: await capability(c, id, a.epoch, "upload", expires),
  });
});
library.post("/me/signature", async (c) => {
  const {
    id,
    host,
    shape: style,
  } = await body(
    c,
    z.object({ id: uid, host: z.string().trim().max(36), shape }),
  );
  changed(
    await sql(
      c.env,
      "UPDATE albums SET host=?,shape=? WHERE owner=? AND id=? AND trashedAt IS NULL",
      host,
      style,
      c.var.owner,
      id,
    ).run(),
  );
  return c.json({ ok: true });
});
export async function guestAccess(c: Ctx) {
  const { id, role } = accessSchema.parse({
    id: c.req.param("album"),
    role: c.req.param("mode"),
  });
  const path = "/api/g/" + id + "/" + role;
  const isEntry = c.req.path === path + "/enter";
  if (isEntry) await rate(c, "invitations", 120);
  const name = "ad_" + role;
  const key = isEntry
    ? (await body(c, z.object({ token: z.string().max(100) }))).token
    : getCookie(c, name);
  const pair = key?.match(/^(\d{13})\.([A-Za-z0-9_-]{43})$/);
  const denied = "This invitation is unavailable. Ask the host for a new link.";
  check(pair && +pair[1] > Date.now(), denied, 403);
  const a = await sql(
    c.env,
    "SELECT id,owner,epoch,uploadsPaused,cover,feed FROM albums WHERE id=? AND trashedAt IS NULL AND restricted=0 AND EXISTS(SELECT 1 FROM user WHERE id=albums.owner AND restricted=0) AND EXISTS(SELECT 1 FROM controls WHERE sharing=1)",
    id,
  ).first<Guest>();
  check(
    a && (await capability(c, id, a.epoch, role, +pair[1], pair[2])),
    denied,
    403,
  );
  c.set("guest", { ...a, role });
  c.set("owner", a.owner);
  if (isEntry)
    setCookie(c, name, key!, {
      httpOnly: true,
      secure: c.env.ORIGIN.startsWith("https:"),
      sameSite: "Strict",
      path,
      maxAge: Math.min(86400, Math.ceil((+pair[1] - Date.now()) / 1000)),
    });
}
library.post("/g/:album/:mode/enter", (c) => c.json({ ok: true }));
library.get("/g/:album/:mode/library", async (c) => {
  const guest = c.var.guest!;
  // Keep unrelated libraries, private notes and unapproved files out of the guest feed.
  const revision = await hash([guest.epoch, guest.role, guest.feed].join(":"));
  if (c.req.query("since") === revision) return c.json({ unchanged: true });
  const a = await sql(
    c.env,
    "SELECT id,name,date,type,cloth,print,host,uploadsPaused,(SELECT id FROM media WHERE failed=0 AND held=0 AND quarantined=0 AND id=albums.cover AND album=albums.id AND state='ready' AND trashedAt IS NULL) AS cover FROM albums WHERE id=? AND epoch=? AND trashedAt IS NULL",
    guest.id,
    guest.epoch,
  ).first();
  check(a, "This invitation has ended.", 403);
  const data =
    guest.role === "view"
      ? await mediaPage(c, guest)
      : { media: [], next: null };
  return c.json({
    revision,
    albums: [
      withoutNull({
        ...a,
        cloth: a.cloth ? JSON.parse(String(a.cloth)) : null,
        uploadsPaused: !!a.uploadsPaused,
      }),
    ],
    ...data,
  });
});
