import { originalName } from "../components/media-name";
import { b2, storageOk, finishParts, startParts, head } from "./b2";
import { sql, check, rate, hash, changed, type Ctx } from "./common";

export const chunk = 8388608;
type Ref = {
  id: string;
  size: number;
  lease: number;
  mirror: string | null;
  movieUpload?: string | null;
  digest: string;
  versionId: string | null;
};
export type Part = { hash: string; etag: string; copy?: string };
const key = (f: Ref) => f.id + "/original";
const meta = (f: Ref) => ({ customMetadata: { digest: f.digest } });
const message = "Backup storage is busy. Retry shortly.";
// Both stores use the same part numbers. A lost acknowledgement can be replayed
// safely and completion is idempotent across a failure between storage and D1.
export async function savePart(
  c: Ctx,
  f: Ref,
  n: number,
  bytes: ArrayBuffer,
  hash: string,
) {
  await rate(
    c,
    "mirror-writes",
    11500,
    86400,
    "project",
    !f.mirror && f.size > chunk ? 3 : 1,
  );
  const env = c.env,
    r = env.PREVIEWS;
  if (f.size <= chunk) {
    const result = await r.put(key(f), bytes, { ...meta(f), sha256: hash });
    check(result?.size === f.size, message, 503);
    return result.etag;
  }
  if (!f.mirror) {
    const init = await r.createMultipartUpload(key(f), meta(f));
    f.mirror = init.uploadId;
    try {
      const update = await sql(
        env,
        "UPDATE media SET mirror=? WHERE id=? AND lease=? AND state='pending'",
        f.mirror,
        f.id,
        f.lease,
      ).run();
      check(update.meta.changes, message, 503);
    } catch (e) {
      await init.abort().catch(() => {});
      throw e;
    }
  }
  const receipt = await r
    .resumeMultipartUpload(key(f), f.mirror)
    .uploadPart(n + 1, bytes);
  return receipt.etag;
}
export async function finishMirror(env: Env, f: Ref, parts: Part[]) {
  if (!parts.every((p) => p.copy)) {
    if (f.mirror)
      await env.PREVIEWS.resumeMultipartUpload(key(f), f.mirror).abort();
    return 0;
  } // Pre-upgrade reservations are copied by the sweeper.
  let o = await env.PREVIEWS.head(key(f));
  if (!o && f.mirror) {
    const upload = env.PREVIEWS.resumeMultipartUpload(key(f), f.mirror);
    try {
      await upload.complete(
        parts.map((p, i) => ({ partNumber: i + 1, etag: p.copy! })),
      );
    } catch (error) {
      // A lost completion response can leave a committed object.
      o = await env.PREVIEWS.head(key(f));
      if (!o) throw error;
    }
    // The live multipart receipt may omit custom metadata. Verify the
    // committed object's stored metadata, just as we do on a resumed finish.
    o ??= await env.PREVIEWS.head(key(f));
  }
  check(
    o && o.size === f.size && o.customMetadata?.digest === f.digest,
    message,
    503,
  );
  return 1;
}
export async function abortRendition(
  env: Env,
  f: { id: string; movieUpload?: string | null },
) {
  if (!f.movieUpload) return;
  try {
    await env.PREVIEWS.resumeMultipartUpload(
      f.id + "/playback",
      f.movieUpload,
    ).abort();
  } catch (e) {
    if (!/10024|10001|no such upload|does not exist|not found/i.test(String(e)))
      throw e;
  }
}
export async function removeCopies(env: Env, f: Ref) {
  await abortRendition(env, f);
  if (f.mirror) {
    try {
      await env.PREVIEWS.resumeMultipartUpload(key(f), f.mirror).abort();
    } catch (err) {
      if (
        !/10024|10001|no such upload|does not exist|not found/i.test(
          String(err),
        )
      )
        throw err;
    }
  }
  await env.PREVIEWS.delete(
    ["original", "preview", "thumb", "playback"].map((s) => f.id + "/" + s),
  );
}
export function byteRange(input: string | undefined, size: number) {
  if (!input) return undefined;
  const pair = /^bytes=(\d{0,12})-(\d{0,12})$/.exec(input);
  check(pair && (pair[1] || pair[2]), "Invalid range.");
  const start = pair[1] ? Number(pair[1]) : Math.max(0, size - Number(pair[2]));
  const end =
    pair[1] && pair[2] ? Math.min(size - 1, Number(pair[2])) : size - 1;
  if (start > end) return null;
  return { offset: start, length: end - start + 1 };
}
export async function deliver(
  c: Ctx,
  f: Ref & {
    type: string;
    name: string;
    mirrored: number;
    playback: number;
    movieSize: number;
    playable: number;
  },
  headers: Headers,
  playback: boolean,
) {
  check(!playback || f.playable, "Playback copy unavailable.", 404);
  const size = playback ? f.movieSize || f.playback : f.size;
  const range = byteRange(c.req.header("Range"), size);
  if (range === null)
    return new Response(null, {
      status: 416,
      headers: { "Content-Range": "bytes */" + size },
    });
  const span = range
    ? "bytes " +
      range.offset +
      "-" +
      (range.offset + range.length - 1) +
      "/" +
      size
    : "";
  headers.set("Accept-Ranges", "bytes");
  headers.set("Content-Type", playback ? "video/mp4" : f.type);
  if (!playback) headers.set("X-AlbumDays-Digest", f.digest);
  if (!playback)
    headers.set(
      "Content-Disposition",
      "attachment; filename*=UTF-8''" +
        encodeURIComponent(originalName(f.name, f.type)).replace(/'/g, "%27"),
    );
  if (span) headers.set("Content-Range", span);
  const length = range?.length ?? size;
  headers.set("Content-Length", String(length));
  await rate(c, "originals", 240);
  if (playback || f.mirrored) {
    await rate(c, "copy-reads", 95000, 86400, "project");
    let object: R2ObjectBody | null;
    try {
      object = await c.env.PREVIEWS.get(
        f.id + (playback ? "/playback" : "/original"),
        { range },
      );
    } catch {
      console.warn({ event: "copy_read_retry" });
      object = null;
      if (playback) check(false, message, 503);
      // Outage is transient. Avoid copying again on a failed request.
      return fromB2(c.env, f, span, headers, length);
    }
    if (
      object &&
      object.size === size &&
      (playback || object.customMetadata?.digest === f.digest)
    ) {
      return new Response(object.body, { headers, status: range ? 206 : 200 });
    }
    await object?.body.cancel();
    check(!playback, "Playback copy unavailable.", 404);
    check(f.mirrored === 1, "Both copies are currently unavailable.", 503);
    console.warn({ event: "mirror_repair_scheduled" });
    await sql(
      c.env,
      "UPDATE media SET mirrored=0,mirrorAfter=0 WHERE id=? AND state='ready' AND mirrored=1",
      f.id,
    ).run();
  }
  return fromB2(c.env, f, span, headers, length);
}
async function fromB2(
  env: Env,
  f: Ref,
  span: string,
  headers: Headers,
  length: number,
) {
  const r = await b2(
    env,
    f,
    "GET",
    { versionId: f.versionId! },
    undefined,
    span ? { Range: span.split("/")[0].replace(" ", "=") } : {},
  );
  storageOk(r);
  check(
    r.status === (span ? 206 : 200) &&
      Number(r.headers.get("Content-Length")) === length &&
      (!span || r.headers.get("Content-Range") === span),
    "Incomplete original.",
    503,
  );
  return new Response(r.body, { headers, status: r.status });
}
async function verifyRepair(env: Env, f: Ref) {
  const copy = await env.PREVIEWS.get(key(f));
  check(copy && copy.size === f.size, message, 503);
  const input = copy.body.getReader();
  const window = new Uint8Array(Math.min(f.size, chunk)),
    parts: string[] = [];
  let offset = 0,
    count = 0;
  try {
    while (true) {
      const { value, done } = await input.read();
      if (done) break;
      for (let pos = 0; pos < value.length;) {
        const n = Math.min(window.length - offset, value.length - pos);
        window.set(value.subarray(pos, pos + n), offset);
        offset += n;
        pos += n;
        count += n;
        if (offset === window.length) {
          parts.push(await hash(window.buffer));
          offset = 0;
        }
      }
    }
    if (offset) parts.push(await hash(window.buffer.slice(0, offset)));
    check(
      count === f.size && (await hash(parts.join(""))) === f.digest,
      message,
      503,
    );
  } finally {
    await input.cancel().catch(() => {});
  }
}
// One bounded sweep per cron tick. Only repair objects with exact B2 versions.
// Reserve a daily B2 read allowance before fetching. Never release a lease
// until the R2 stream finishes or fails. A purge in flight waits for the lease.
export async function repair(env: Env) {
  let failures = 0;
  const time = Date.now();
  const jobs = await sql(
    env,
    "SELECT id FROM media WHERE state='ready' AND mirrored=0 AND mirrorAfter<=? AND lease<? ORDER BY mirrorAfter LIMIT 3",
    time,
    time,
  ).all<{ id: string }>();
  for (const { id } of jobs.results) {
    const f = await sql(
      env,
      "UPDATE media SET lease=?,mirrorAfter=? WHERE id=? AND state='ready' AND mirrored=0 AND lease<? RETURNING id,size,lease,mirror,digest,versionId",
      Date.now() + 900000,
      time + 3600000,
      id,
      time,
    ).first<Ref>();
    if (!f) continue;
    try {
      const day = (Math.floor(time / 86400000) + 1) * 86400000;
      const ok = await sql(
        env,
        "INSERT INTO limits(id,requests,ends) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET requests=requests+excluded.requests WHERE requests+excluded.requests<=1000000000 RETURNING requests",
        "repair-" + day,
        f.size,
        day,
      ).first();
      if (!ok) {
        failures++;
        continue;
      }
      const source = await b2(env, f, "GET", { versionId: f.versionId! });
      storageOk(source);
      check(
        source.body && Number(source.headers.get("Content-Length")) === f.size,
        message,
        503,
      );
      const o = await env.PREVIEWS.put(key(f), source.body, meta(f));
      check(o && o.size === f.size, message, 503);
      await verifyRepair(env, f);
      await sql(
        env,
        "UPDATE media SET retries=0,mirrored=1,mirrorAfter=0 WHERE id=? AND lease=? AND state='ready'",
        id,
        f.lease,
      ).run();
    } catch {
      failures++;
      await sql(
        env,
        "UPDATE media SET retries=retries+1 WHERE id=? AND lease=?",
        f.id,
        f.lease,
      ).run();
      console.warn({ event: "mirror_repair_retry" });
    } finally {
      await sql(
        env,
        "UPDATE media SET lease=0 WHERE id=? AND lease=?",
        id,
        f.lease,
      ).run();
    }
  }
  return failures;
}
type AuditFile = Ref & {
  type: string;
  parts: string;
  upload: string | null;
  mirrored: number;
  failed: number;
  playable: number;
};
const hour = 3600000;
// One scheduled check per tick keeps B2 HEADs inside the daily free budget.
// State 2 serves the good R2 object while we rebuild the missing B2 version.
export async function auditCopies(env: Env) {
  const now = Date.now(),
    lease = now + 900000;
  const f = await sql(
    env,
    `UPDATE media SET lease=?,mirrorAfter=? WHERE id=(
 SELECT id FROM media WHERE state='ready' AND mirrored IN (1,2) AND mirrorAfter<=? AND lease<?
 ORDER BY mirrored DESC,mirrorAfter LIMIT 1) RETURNING *`,
    lease,
    now + hour,
    now,
    now,
  ).first<AuditFile>();
  if (!f) return 0;
  try {
    const good = await env.PREVIEWS.head(key(f));
    const stored = await b2(env, f, "HEAD", { versionId: f.versionId! });
    const first =
      stored.ok && Number(stored.headers.get("Content-Length")) === f.size;
    if (good?.size !== f.size || good.customMetadata?.digest !== f.digest) {
      check(first, "Neither provider could verify the original.", 503);
      await sql(
        env,
        "UPDATE media SET mirrored=0,mirrorAfter=0 WHERE id=? AND lease=? AND state='ready'",
        f.id,
        lease,
      ).run();
      console.warn({ event: "mirror_repair_scheduled" });
    } else if (!first) {
      if (f.mirrored === 1) {
        changed(
          await sql(
            env,
            "UPDATE media SET mirrored=2 WHERE id=? AND lease=? AND state='ready'",
            f.id,
            lease,
          ).run(),
        );
        console.warn({ event: "primary_repair_started" });
      }
      await restoreB2(env, f);
    } else {
      const missing =
        !f.failed &&
        (!(await env.PREVIEWS.head(f.id + "/thumb")) ||
          !(await env.PREVIEWS.head(f.id + "/preview")));
      const missingClip =
        !!f.playable && !(await env.PREVIEWS.head(f.id + "/playback"));
      if (missing || missingClip) {
        await sql(
          env,
          "UPDATE media SET failed=?,playable=?,edits=edits+1 WHERE id=? AND lease=? AND state='ready'",
          missing ? 1 : f.failed,
          missingClip ? 0 : f.playable,
          f.id,
          lease,
        ).run();
        console.warn({ event: "derivative_missing" });
      }
      await sql(
        env,
        "UPDATE media SET retries=0,mirrorAfter=? WHERE id=? AND lease=?",
        now + 24 * hour,
        f.id,
        lease,
      ).run();
    }
  } catch {
    await sql(
      env,
      "UPDATE media SET retries=retries+1 WHERE id=? AND lease=?",
      f.id,
      f.lease,
    ).run();
    console.warn({ event: "media_audit_retry" });
    return 1;
  } finally {
    await sql(
      env,
      "UPDATE media SET lease=0 WHERE id=? AND lease=?",
      f.id,
      lease,
    ).run();
  }
  return 0;
}
async function restoreB2(env: Env, f: AuditFile) {
  const parts: Part[] = JSON.parse(f.parts);
  const total = Math.ceil(f.size / chunk);
  // Four parts or 32 MiB per tick. Preserve the cursor between cron runs.
  if (total > 1 && !f.upload) {
    f.upload = await startParts(env, f, f.type);
    changed(
      await sql(
        env,
        "UPDATE media SET upload=? WHERE id=? AND lease=?",
        f.upload,
        f.id,
        f.lease,
      ).run(),
    );
  }
  for (let n = 0; n < 4 && parts.length < total; n++) {
    const offset = parts.length * chunk,
      length = Math.min(chunk, f.size - offset);
    const copy = await env.PREVIEWS.get(key(f), { range: { offset, length } });
    check(
      copy && copy.size === f.size && copy.customMetadata?.digest === f.digest,
      message,
      503,
    );
    const bytes = await copy.arrayBuffer();
    check(bytes.byteLength === length, message, 503);
    const digest = await hash(bytes);
    if (parts.length + 1 === total)
      check(
        (await hash(parts.map((p) => p.hash).join("") + digest)) === f.digest,
        message,
        503,
      );
    const result = await b2(
      env,
      f,
      "PUT",
      f.upload
        ? { uploadId: f.upload, partNumber: String(parts.length + 1) }
        : {},
      bytes,
      { "Content-Type": f.type, "x-amz-content-sha256": digest },
    );
    storageOk(result);
    const etag = result.headers.get("etag");
    await result.body?.cancel();
    check(etag && /^"?[A-Za-z0-9._-]{8,130}"?$/.test(etag), message, 503);
    parts.push({ hash: digest, etag });
    changed(
      await sql(
        env,
        "UPDATE media SET parts=? WHERE id=? AND state='ready' AND lease=?",
        JSON.stringify(parts),
        f.id,
        f.lease,
      ).run(),
    );
  }
  if (parts.length !== total) {
    await sql(
      env,
      "UPDATE media SET mirrorAfter=0 WHERE id=? AND lease=?",
      f.id,
      f.lease,
    ).run();
    return;
  }
  let current = await head(env, f);
  if (
    f.upload &&
    (!current || current.version === f.versionId || current.size !== f.size)
  ) {
    await finishParts(
      env,
      f,
      parts.map((p) => p.etag),
    );
    current = await head(env, f);
  }
  check(current && current.size === f.size, message, 503);
  changed(
    await sql(
      env,
      "UPDATE media SET retries=0,mirrored=1,mirrorAfter=?,upload=NULL,parts='[]',versionId=? WHERE id=? AND lease=? AND state='ready'",
      Date.now() + 24 * hour,
      current.version,
      f.id,
      f.lease,
    ).run(),
  );
  console.log({ event: "primary_restored" });
}
