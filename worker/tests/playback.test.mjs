// Exercise optional playback and quota rollback without involving production.
import { createHash, randomUUID } from "node:crypto";
import { test } from "node:test";
import assert from "node:assert/strict";
import { runtime } from "./runtime.mjs";
import { storageLab, testStorage } from "./object-store.mjs";
import { launch, device, enroll, request, origin } from "./support.mjs";
const hash = (b) => createHash("sha256").update(b).digest("hex");
test("A failed or abandoned conversion releases its reservation and never hides a verified original", async (t) => {
  const lab = storageLab(),
    { mf, db } = await runtime({
      port: 8787,
      bindings: testStorage,
      outboundService: lab.outboundService,
    });
  t.after(() => mf.dispose());
  const b = await launch();
  t.after(() => b.close());
  const { page: p } = await device(b);
  assert.equal(await enroll(p), 200);
  const call = (route, body) => request(p, "me/" + route, body);
  const id = randomUUID();
  await call("album", {
    id,
    name: "Movies",
    date: "2026-12-27",
    type: "Concert",
  });
  const secret = randomUUID(),
    first = Buffer.alloc(8388608),
    last = Buffer.alloc(983, 2);
  first.write("ftypisom", 4);
  const digest = hash(hash(first) + hash(last)),
    size = first.length + last.length;
  const upload = await call("uploads", {
    album: id,
    name: "film.mp4",
    size,
    by: "Host",
    type: "video/mp4",
    secret,
    digest,
    failed: true,
    previewSize: 1,
  });
  assert.equal(upload.status, 200);
  const key = upload.body.id,
    root = origin + "/api/me/uploads/" + key + "/";
  const send = async (path, data, total = size) =>
    (
      await p.request.put(root + path, {
        data,
        headers: {
          origin,
          "Content-Type": "application/octet-stream",
          "X-AlbumDays": "1",
          "X-Upload-Key": secret,
          "X-Part-Hash": hash(data),
          "X-Playback-Size": String(total),
        },
      })
    ).status();
  assert.equal(await send("part/0", first), 200);
  assert.equal(await send("playback/0", last, last.length), 400);
  assert.equal(await send("part/1", last), 200);
  assert.equal(await send("playback/1", last), 400);
  assert.equal(await send("playback/0", last, size + 1), 400);
  const quota = () =>
    db.prepare("SELECT previews FROM capacity").first("previews");
  await db.prepare("UPDATE capacity SET previews=3999999999").run();
  assert.equal(await send("playback/0", first), 409);
  assert.equal(await quota(), 3999999999);
  await db.prepare("UPDATE capacity SET previews=1").run();
  assert.equal(await send("playback/0", first), 200);
  assert.equal(await send("playback/0", first), 200);
  assert.equal(await quota(), size + 1);
  assert.equal(await send("finish", Buffer.alloc(1)), 200);
  assert.equal(await quota(), 1);
  const row = await db
    .prepare(
      "SELECT state,movieUpload,movieSize,playable FROM media WHERE id=?",
    )
    .bind(key)
    .first();
  assert.deepEqual(row, {
    state: "ready",
    movieUpload: null,
    movieSize: 0,
    playable: 0,
  });
  const r2 = await mf.getR2Bucket("PREVIEWS");
  assert.equal(await r2.head(key + "/playback"), null);
  assert.equal((await r2.head(key + "/original")).size, size);
  assert.deepEqual(lab.objects.get(key), Buffer.concat([first, last]));
});
