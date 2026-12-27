import { mediaNameAllowed } from "../components/media-name";
import { Hono } from "hono";
import { z } from "zod";
import {
  sql,
  body,
  changed,
  check,
  rate,
  hash,
  random,
  uid,
  label,
  type Bindings,
  type Ctx,
  Fault,
} from "./common";
import { b2, erase, finishParts, head, startParts, storageOk } from "./b2";
import {
  chunk,
  savePart,
  abortRendition,
  finishMirror,
  removeCopies,
  deliver,
  type Part,
} from "./mirror";
const infoSchema = z.object({
  width: z.int().positive().max(200000).optional(),
  height: z.int().positive().max(200000).optional(),
  seconds: z.number().nonnegative().max(604800).optional(),
  captured: z.iso.date().optional(),
  camera: label(90).optional(),
  fingerprint: z
    .string()
    .regex(/^[a-f0-9]{22}$/)
    .optional(),
});
const hex = z.string().regex(/^[0-9a-f]{64}$/);
const mime = z.enum([
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
  "image/avif",
  "image/heic",
  "image/heif",
  "image/x-raw",
  "image/bmp",
  "video/x-matroska",
  "video/quicktime",
  "video/mp4",
  "video/webm",
]);
const draft = z.object({
  album: uid,
  name: label(255),
  type: mime,
  size: z.int().positive().max(1000000000),
  by: label(80),
  digest: hex,
  secret: uid,
  info: infoSchema.optional(),
  failed: z.boolean().default(false),
  playback: z.int().min(0).max(chunk).default(0),
  previewSize: z.int().positive().max(2500000),
  legacy: z
    .object({
      id: uid,
      date: z.int().positive(),
      by: label(80),
      source: z.enum(["library", "guest"]),
      favorite: z.boolean(),
      held: z.boolean().optional(),
      note: z
        .string()
        .max(400)
        .regex(/^[^\u0000-\u001f\u007f]*$/)
        .optional(),
      trashedAt: z.int().positive().optional(),
    })
    .optional(),
});
type FileRow = {
  mirror: string | null;
  mirrored: number;
  playback: number;
  movieSize: number;
  movieUpload: string | null;
  movieParts: string;
  playable: number;
  quarantined: number;
  held: number;
  failed: number;
  id: string;
  by: string;
  owner: string;
  album: string;
  type: string;
  name: string;
  size: number;
  previewSize: number;
  source: string;
  epoch: string | null;
  secret: string;
  digest: string;
  upload: string | null;
  parts: string;
  versionId: string | null;
  state: string;
  lease: number;
  expiry: number;
  trashedAt: number | null;
  imported: string | null;
};

const now = () => Date.now();
const expiry = () => now() + 86400000;
const invalid = "This upload has expired or was canceled.";
function uploading(c: Ctx, album: string) {
  const g = c.var.guest;
  if (g)
    check(
      g.role === "upload" && g.id === album && !g.uploadsPaused,
      "Guest uploads are unavailable.",
      403,
    );
}
const existing = (c: Ctx, id: string) =>
  sql(
    c.env,
    "SELECT * FROM media WHERE id=? AND owner=?",
    id,
    c.var.owner,
  ).first<FileRow>();
function matches(type: string, bytes: ArrayBuffer) {
  const h = new Uint8Array(bytes, 0, Math.min(36, bytes.byteLength));
  const s = String.fromCharCode(...h);
  switch (type) {
    case "image/jpeg":
      return h[0] === 255 && h[1] === 216 && h[2] === 255;
    case "image/png":
      return s.startsWith("\x89PNG\r\n\x1a\n");
    case "image/gif":
      return /^GIF8[79]a/.test(s);
    case "image/webp":
      return s.startsWith("RIFF") && s.slice(8, 12) === "WEBP";
    case "image/heic":
    case "image/heif":
      return (
        s.slice(4, 8) === "ftyp" &&
        /heic|heix|hevc|hevx|heim|heis|mif1|msf1/.test(s)
      );
    case "image/x-raw":
      return (
        /^(?:II\x2a\x00|MM\x00\x2a|IIRO|IIRS|IIU\x00|FUJIFILMCCD-RAW)/.test(
          s,
        ) || s.slice(4, 12) === "ftypcrx "
      );
    case "image/bmp":
      return s.startsWith("BM") && h.length >= 26;
    case "video/x-matroska":
    case "video/webm":
      return s.startsWith("\x1a\x45\xdf\xa3");
    case "image/avif":
      return s.slice(4, 8) === "ftyp" && /avi[fs]/.test(s);
    case "video/quicktime":
      return ["ftyp", "wide", "moov", "mdat", "free"].includes(s.slice(4, 8));
    case "video/mp4":
      return s.slice(4, 8) === "ftyp" && !/avi[fs]|heic|mif1/.test(s);
    default:
      return false;
  }
}
export const transfers = new Hono<Bindings>();
transfers.post("/cancel", async (c) => {
  check(!c.var.guest, "Only the album owner can cancel transfers.", 403);
  const { id } = await body(c, z.object({ id: uid }));
  changed(
    await sql(
      c.env,
      "UPDATE media SET state='purge',expiry=0 WHERE id=? AND owner=? AND state='pending'",
      id,
      c.var.owner,
    ).run(),
  );
  c.executionCtx.waitUntil(collect(c.env, c.var.owner));
  return c.json({ ok: true });
});
transfers.post("/uploads", async (c) => {
  const a = await body(c, draft);
  const g = c.var.guest,
    owner = c.var.owner,
    env = c.env;
  uploading(c, a.album);
  check(!g || !a.legacy, "Import requires an owner.", 403);
  check(
    (!a.failed || a.previewSize === 1) &&
      (!a.playback || a.type.startsWith("video/")),
    "Invalid media details.",
  );
  check(
    mediaNameAllowed(a.name, a.type),
    "Check the file extension and name before uploading.",
  );
  await rate(c, "files", 120, 60);
  if (g) await rate(c, "guest-reservations", 600, 3600, g.id);
  const parent = await sql(
    env,
    "SELECT imported,sampleRef FROM albums WHERE owner=? AND id=? AND trashedAt IS NULL",
    owner,
    a.album,
  ).first();
  check(parent, "Album unavailable.", 404);
  check(
    !a.legacy || parent.imported === 1 || parent.sampleRef,
    "Not an imported album.",
    403,
  );
  const secret = await hash(a.secret);
  const prior = await sql(
    env,
    "SELECT * FROM media WHERE album=? AND owner=? AND digest=?",
    a.album,
    owner,
    a.digest,
  ).first<FileRow>();
  if (prior) {
    const same = prior.secret === secret && prior.epoch === (g?.epoch ?? null);
    if (
      prior.state === "ready" &&
      (same || (a.legacy && prior.imported === a.legacy.id))
    )
      return c.json({ id: prior.id, done: true });
    if (
      prior.state === "pending" &&
      same &&
      prior.expiry > now() &&
      prior.size === a.size &&
      prior.type === a.type
    ) {
      return c.json({
        id: prior.id,
        next: JSON.parse(prior.parts).length,
        playable: !!prior.playable,
        playback: prior.playback,
      });
    }
    if (!g && prior.state === "pending")
      throw new Fault(
        409,
        "A transfer is incomplete. Retry on the original device or cancel it in Settings.",
      );
    if (!g && prior.state === "ready")
      return c.json({
        id: prior.id,
        duplicate: true,
        trashed: !!prior.trashedAt,
      });
    throw new Fault(409, "Duplicate or pending upload. Try another file.");
  }
  const id = random(),
    m = a.legacy;
  await sql(
    env,
    `INSERT INTO media (id,owner,album,name,type,size,previewSize,by,source,date,favorite,trashedAt,digest,epoch,secret,expiry,imported,info,failed,playback,note,held)
 VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    id,
    owner,
    a.album,
    a.name,
    a.type,
    a.size,
    a.previewSize,
    m?.by || a.by,
    g ? "guest" : m?.source || "library",
    m?.date || now(),
    m?.favorite ? 1 : 0,
    m?.trashedAt ?? null,
    a.digest,
    g?.epoch ?? null,
    secret,
    expiry(),
    m?.id ?? null,
    JSON.stringify(a.info || {}),
    +a.failed,
    a.playback,
    m?.note ?? "",
    +(m?.source === "guest" && !!m.held),
  ).run();
  return c.json({ id, next: 0 });
});
async function lock(c: Ctx, action: (f: FileRow) => Promise<Response>) {
  const id = uid.parse(c.req.param("id")),
    f = await existing(c, id),
    env = c.env;
  check(
    f &&
      f.secret === (await hash(uid.parse(c.req.header("X-Upload-Key")))) &&
      f.epoch === (c.var.guest?.epoch ?? null),
    invalid,
    403,
  );
  uploading(c, f.album);
  if (f.state === "ready") {
    // Drain bounded retries before acknowledging. Otherwise the connection
    // can reset while an uploading client is still sending its last part.
    await c.req.arrayBuffer();
    return c.json({ done: true, id });
  }
  const lease = now() + 300000;
  const locked = await sql(
    env,
    `UPDATE media SET lease=? WHERE id=? AND owner=? AND state='pending' AND expiry>? AND lease<? AND EXISTS
 (SELECT 1 FROM albums WHERE id=media.album AND owner=media.owner AND trashedAt IS NULL AND restricted=0 AND (SELECT uploads FROM controls)=1 AND (media.epoch IS NULL OR (uploadsPaused=0 AND epoch=media.epoch))) RETURNING *`,
    lease,
    id,
    c.var.owner,
    now(),
    now(),
  ).first<FileRow>();
  if (!locked && f.state === "pending" && f.lease > now())
    c.header("Retry-After", "2");
  check(locked, "This upload is busy, expired or paused. Retry shortly.", 409);
  try {
    return await action(locked);
  } finally {
    await sql(
      env,
      "UPDATE media SET lease=0 WHERE id=? AND lease=?",
      id,
      lease,
    ).run();
  }
}
async function data(c: Ctx, size: number) {
  check(
    c.req.header("Content-Type") === "application/octet-stream" &&
      Number(c.req.header("Content-Length")) === size,
    "Incomplete upload.",
    400,
  );
  const bytes = await c.req.arrayBuffer();
  check(bytes.byteLength === size, "Incomplete upload.");
  return bytes;
}
transfers.put("/uploads/:id/part/:part", async (c) =>
  lock(c, async (f) => {
    const env = c.env,
      index = Number(c.req.param("part")),
      parts: Part[] = JSON.parse(f.parts);
    check(
      Number.isInteger(index) &&
        index >= 0 &&
        index * chunk < f.size &&
        index <= parts.length,
      "Unexpected upload part.",
    );
    const digest = hex.parse(c.req.header("X-Part-Hash"));
    const bytes = await data(c, Math.min(f.size - index * chunk, chunk));
    check((await hash(bytes)) === digest, "File changed. Select it again.");
    if (index < parts.length) {
      check(parts[index].hash === digest, "Part changed.", 409);
      return c.json({ next: parts.length });
    }
    check(
      index > 0 || (bytes.byteLength >= 14 && matches(f.type, bytes)),
      "File type does not match its contents.",
      415,
    );
    const multi = f.size > chunk;
    const copy = await savePart(c, f, index, bytes, digest);
    if (multi && !f.upload) {
      f.upload = await startParts(env, f, f.type);
      await sql(
        env,
        "UPDATE media SET upload=? WHERE id=?",
        f.upload,
        f.id,
      ).run();
    }
    const query: Record<string, string> = multi
      ? { uploadId: f.upload!, partNumber: String(index + 1) }
      : {};
    const r = await b2(env, f, "PUT", query, bytes, {
      "Content-Type": f.type,
      "x-amz-content-sha256": digest,
    });
    storageOk(r);
    const etag = r.headers.get("etag") || "";
    await r.body?.cancel();
    check(
      /^"?[A-Za-z0-9._-]{8,130}"?$/.test(etag),
      "Missing storage receipt.",
      503,
    );
    parts.push({ etag, hash: digest, copy });
    changed(
      await sql(
        env,
        "UPDATE media SET parts=?,expiry=? WHERE id=? AND lease=? AND state='pending'",
        JSON.stringify(parts),
        expiry(),
        f.id,
        f.lease,
      ).run(),
    );
    return c.json({ next: parts.length });
  }),
);
// The browser can send a longer playback copy only after all originals are
// committed. Persist receipts under the original upload lease. A retried part
// must be identical, even if a browser re-encoded the movie after reloading.
transfers.put("/uploads/:id/playback/:index", async (c) =>
  lock(c, async (f) => {
    const env = c.env,
      key = f.id + "/playback",
      total = Number(c.req.header("X-Playback-Size")),
      n = Number(c.req.param("index"));
    const parts: (R2UploadedPart & { hash: string })[] = JSON.parse(
      f.movieParts,
    );
    check(
      f.type.startsWith("video/") &&
        !f.playback &&
        JSON.parse(f.parts).length === Math.ceil(f.size / chunk) &&
        Number.isSafeInteger(total) &&
        total > 0 &&
        total <= 8 * chunk &&
        (total <= chunk || total <= f.size) &&
        (!f.movieSize || f.movieSize === total) &&
        Number.isInteger(n) &&
        n >= 0 &&
        n * chunk < total &&
        (f.playable || n <= parts.length),
      "Invalid playback size or order.",
    );
    const digest = hex.parse(c.req.header("X-Part-Hash"));
    const part = await data(c, Math.min(chunk, total - n * chunk));
    check(
      (await hash(part)) === digest && (n !== 0 || matches("video/mp4", part)),
      "Invalid playback data.",
      415,
    );
    if (f.playable) return c.json({ ok: true });
    if (parts[n]) {
      check(parts[n].hash === digest, "Playback changed.", 409);
      if (parts.length !== Math.ceil(total / chunk))
        return c.json({ ok: true });
    }
    const bucket = env.PREVIEWS;
    if (total <= chunk) {
      await rate(c, "playback-writes", 1000, 86400, "project");
      changed(
        await sql(
          env,
          "UPDATE media SET movieSize=? WHERE id=? AND lease=? AND state='pending'",
          total,
          f.id,
          f.lease,
        ).run(),
      );
      const o = await bucket.put(key, part, {
        sha256: digest,
        httpMetadata: { contentType: "video/mp4" },
      });
      check(o?.size === total, "Video copy missing.", 503);
      changed(
        await sql(
          env,
          "UPDATE media SET playable=1 WHERE id=? AND lease=? AND state='pending'",
          f.id,
          f.lease,
        ).run(),
      );
      return c.json({ ok: true });
    }
    if (!parts[n]) {
      await rate(
        c,
        "playback-writes",
        1000,
        86400,
        "project",
        f.movieUpload ? 1 : 3,
      );
      if (!f.movieUpload) {
        changed(
          await sql(
            env,
            "UPDATE media SET movieSize=? WHERE id=? AND lease=? AND state='pending'",
            total,
            f.id,
            f.lease,
          ).run(),
        );
        const job = await bucket.createMultipartUpload(key, {
          httpMetadata: { contentType: "video/mp4" },
        });
        try {
          changed(
            await sql(
              env,
              "UPDATE media SET movieUpload=? WHERE id=? AND lease=? AND state='pending'",
              job.uploadId,
              f.id,
              f.lease,
            ).run(),
          );
        } catch (error) {
          await job.abort().catch(() => {});
          throw error;
        }
        f.movieUpload = job.uploadId;
      }
      const receipt = await bucket
        .resumeMultipartUpload(key, f.movieUpload)
        .uploadPart(n + 1, part);
      parts.push({ partNumber: n + 1, etag: receipt.etag, hash: digest });
      changed(
        await sql(
          env,
          "UPDATE media SET movieParts=?,expiry=? WHERE id=? AND lease=? AND state='pending'",
          JSON.stringify(parts),
          expiry(),
          f.id,
          f.lease,
        ).run(),
      );
    }
    if (parts.length === Math.ceil(total / chunk)) {
      let stored = await bucket.head(key);
      if (!stored) {
        const job = bucket.resumeMultipartUpload(key, f.movieUpload!);
        try {
          await job.complete(
            parts.map(({ partNumber, etag }) => ({ partNumber, etag })),
          );
        } catch (e) {
          if (!(await bucket.head(key))) throw e;
        }
        stored = await bucket.head(key);
      }
      check(stored?.size === total, "Unable to verify playback copy.", 503);
      changed(
        await sql(
          env,
          "UPDATE media SET playable=1,movieParts='[]',movieUpload=NULL WHERE id=? AND state='pending' AND lease=?",
          f.id,
          f.lease,
        ).run(),
      );
    }
    return c.json({ ok: true });
  }),
);
transfers.put("/uploads/:id/playback", async (c) =>
  lock(c, async (f) => {
    check(
      f.playback > 0 &&
        f.type.startsWith("video/") &&
        JSON.parse(f.parts).length === Math.ceil(f.size / chunk),
      "Playback unavailable.",
    );
    const bytes = await data(c, f.playback);
    if (!f.playable) {
      check(matches("video/mp4", bytes), "Invalid video copy.", 415);
      await rate(c, "playback-writes", 1000, 86400, "project");
      await c.env.PREVIEWS.put(f.id + "/playback", bytes, {
        httpMetadata: { contentType: "video/mp4" },
      });
      changed(
        await sql(
          c.env,
          "UPDATE media SET playable=1 WHERE id=? AND lease=? AND state='pending'",
          f.id,
          f.lease,
        ).run(),
      );
    }
    return c.json({ ok: true });
  }),
);
transfers.put("/uploads/:id/finish", async (c) =>
  lock(c, async (f) => {
    const env = c.env,
      parts: Part[] = JSON.parse(f.parts);
    check(
      parts.length === Math.ceil(f.size / chunk) &&
        (await hash(parts.map((p) => p.hash).join(""))) === f.digest,
      "Some parts are missing. Select the original and retry.",
    );
    const size = Number(c.req.header("Content-Length"));
    check(size > 0 && size <= 2500000, "Invalid preview.");
    const failed = size === 1;
    check(
      !failed || f.failed,
      "Select the original on a device that can preview it.",
    );
    const bytes = await data(c, size),
      cut = Number(c.req.header("X-Thumb-Length"));
    if (!failed) {
      check(
        Number.isInteger(cut) &&
          cut > 0 &&
          cut < bytes.byteLength &&
          cut <= 500000,
        "Invalid preview.",
      );
      check(
        [bytes.slice(0, cut), bytes.slice(cut)].every(
          (b) =>
            matches("image/jpeg", b) &&
            new Uint8Array(b).at(-2) === 255 &&
            new Uint8Array(b).at(-1) === 217,
        ),
        "Invalid preview.",
        415,
      );
    }
    if (size !== f.previewSize)
      changed(
        await sql(
          env,
          "UPDATE media SET previewSize=?,failed=? WHERE id=? AND lease=? AND state='pending'",
          size,
          +failed,
          f.id,
          f.lease,
        ).run(),
      );
    // Never expose partial video. Clean up an optional conversion abandoned
    // due to a dropped connection, changed encode or exhausted quota.
    if (!f.playable && f.movieSize) {
      await abortRendition(env, f);
      await env.PREVIEWS.delete(f.id + "/playback");
      changed(
        await sql(
          env,
          "UPDATE media SET movieSize=0,movieUpload=NULL,movieParts='[]' WHERE id=? AND lease=? AND state='pending'",
          f.id,
          f.lease,
        ).run(),
      );
    }
    const mirrored = await finishMirror(env, f, parts);
    let stored = await head(env, f);
    if (f.upload && !stored) {
      // B2 may commit a completed multipart upload before the response reaches
      // the edge. Check for the durable receipt before asking for a retry.
      try {
        await finishParts(
          env,
          f,
          parts.map((p) => p.etag),
        );
      } catch (e) {
        stored = await head(env, f);
        if (!stored) throw e;
      }
      stored ||= await head(env, f);
      if (!stored) {
        await new Promise((resolve) => setTimeout(resolve, 500));
        stored = await head(env, f);
      }
    }
    check(
      stored && stored.size === f.size,
      "Could not verify the original. Retry shortly.",
      503,
    );
    if (!failed) {
      const thumb = bytes.slice(0, cut),
        preview = bytes.slice(cut);
      await rate(c, "preview-writes", 5000, 86400, "project");
      const opts = { httpMetadata: { contentType: "image/jpeg" } };
      const puts = await Promise.allSettled([
        env.PREVIEWS.put(f.id + "/thumb", thumb, opts),
        env.PREVIEWS.put(f.id + "/preview", preview, opts),
      ]);
      check(
        puts.every((p) => p.status === "fulfilled"),
        "Preview storage unavailable.",
        503,
      );
    } else console.warn({ event: "original_without_preview" });
    const r = await sql(
      env,
      "UPDATE media SET state='ready',held=CASE WHEN epoch IS NOT NULL THEN (SELECT review FROM albums WHERE id=media.album) ELSE held END,mirrored=?,mirror=NULL,versionId=?,upload=NULL,parts='[]',expiry=0 WHERE id=? AND lease=? AND state='pending'",
      mirrored,
      stored.version,
      f.id,
      f.lease,
    ).run();
    check(r.meta.changes, invalid, 409);
    return c.json({ done: true, id: f.id });
  }),
);
// A host with a compatible decoder can regenerate a failed derivative.
transfers.put("/files/:id/repair", async (c) => {
  check(!c.var.guest, "Only the host can repair previews.", 403);
  const id = uid.parse(c.req.param("id")),
    size = Number(c.req.header("Content-Length")),
    cut = Number(c.req.header("X-Thumb-Length"));
  check(
    size > 0 &&
      size <= 2500000 &&
      Number.isInteger(cut) &&
      cut > 0 &&
      cut < size &&
      cut <= 500000,
    "Invalid preview.",
  );
  const bytes = await data(c, size),
    thumb = bytes.slice(0, cut),
    preview = bytes.slice(cut);
  check(
    [thumb, preview].every(
      (b) =>
        matches("image/jpeg", b) &&
        new Uint8Array(b).at(-2) === 255 &&
        new Uint8Array(b).at(-1) === 217,
    ),
    "Invalid preview.",
    415,
  );
  let info;
  try {
    info = infoSchema.parse(
      JSON.parse(decodeURIComponent(c.req.header("X-Media-Info") || "{}")),
    );
  } catch {
    throw new Fault(400, "Invalid preview details.");
  }
  await rate(c, "preview-writes", 5000, 86400, "project");
  const lease = now() + 300000;
  changed(
    await sql(
      c.env,
      "UPDATE media SET lease=?,previewSize=? WHERE id=? AND owner=? AND state='ready' AND lease<? AND failed=1",
      lease,
      size,
      id,
      c.var.owner,
      now(),
    ).run(),
  );
  try {
    const opts = { httpMetadata: { contentType: "image/jpeg" } };
    const puts = await Promise.allSettled([
      c.env.PREVIEWS.put(id + "/thumb", thumb, opts),
      c.env.PREVIEWS.put(id + "/preview", preview, opts),
    ]);
    check(
      puts.every((p) => p.status === "fulfilled"),
      "Preview storage unavailable.",
      503,
    );
    changed(
      await sql(
        c.env,
        "UPDATE media SET info=?,failed=0,edits=edits+1 WHERE id=? AND owner=? AND state='ready' AND lease=?",
        JSON.stringify(info),
        id,
        c.var.owner,
        lease,
      ).run(),
    );
    return c.json({ ok: true });
  } finally {
    await sql(
      c.env,
      "UPDATE media SET lease=0 WHERE id=? AND lease=?",
      id,
      lease,
    ).run();
  }
});
transfers.get("/files/:id/:size", async (c) => {
  const id = uid.parse(c.req.param("id")),
    size = z
      .enum(["original", "thumb", "preview", "playback"])
      .parse(c.req.param("size"));
  const f = await existing(c, id),
    g = c.var.guest;
  check(f && f.state === "ready", "File unavailable.", 404);
  if (g)
    check(
      g.id === f.album &&
        !f.held &&
        !f.quarantined &&
        !f.trashedAt &&
        (g.role === "view" || (g.cover === id && size === "thumb")),
      "File unavailable.",
      404,
    );
  const headers = new Headers({
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; sandbox",
    "Cross-Origin-Resource-Policy": "same-origin",
  });
  if (size === "thumb" || size === "preview") {
    check(!f.failed, "Preview unavailable.", 404);
    await rate(c, "preview-reads", 60000, 86400, "project");
    const item = await c.env.PREVIEWS.get(id + "/" + size);
    check(item, "Preview unavailable.", 404);
    headers.set("Content-Type", "image/jpeg");
    return new Response(item.body, { headers });
  }
  return deliver(c, f, headers, size === "playback");
});
export async function collect(env: Env, owner?: string) {
  let failures = 0;
  const time = now();
  if (!owner)
    await env.DB.batch([
      sql(
        env,
        "UPDATE media SET state='purge' WHERE id IN (SELECT id FROM media WHERE state='pending' AND expiry<? AND lease<? LIMIT 50)",
        time,
        time,
      ),
      ...["limits", "session", "verification"].map((t) =>
        sql(
          env,
          "DELETE FROM " +
            t +
            " WHERE id IN (SELECT id FROM " +
            t +
            " WHERE " +
            (t === "limits" ? "ends" : "expiresAt") +
            "<? LIMIT 500)",
          time,
        ),
      ),
    ]);
  const jobs = await sql(
    env,
    "SELECT id FROM media WHERE state='purge' AND lease<? AND expiry<=?" +
      (owner ? " AND owner=?" : "") +
      " LIMIT 6",
    time,
    time,
    ...(owner ? [owner] : []),
  ).all<{ id: string }>();
  for (const { id } of jobs.results) {
    const f = await sql(
      env,
      "UPDATE media SET lease=? WHERE id=? AND state='purge' AND lease<? RETURNING *",
      now() + 300000,
      id,
      now(),
    ).first<FileRow>();
    if (!f) continue;
    try {
      await erase(env, f);
      await removeCopies(env, f);
      await sql(
        env,
        "DELETE FROM media WHERE id=? AND state='purge' AND lease=?",
        id,
        f.lease,
      ).run();
    } catch {
      await sql(
        env,
        "UPDATE media SET retries=retries+1,expiry=? WHERE id=?",
        now() + 1800000,
        id,
      ).run();
      failures++;
      console.warn({ event: "cleanup_retry" });
    }
  }
  return failures;
}
