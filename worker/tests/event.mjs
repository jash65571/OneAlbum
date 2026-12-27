// Local event burst. Bound to localhost with disposable storage and sessions.
// No configurable target or cloud credentials.
import { runtime } from "./runtime.mjs";
import { storageLab, testStorage } from "./object-store.mjs";
import { launch, device, enroll, request, origin } from "./support.mjs";
import { request as client } from "@playwright/test";
import { randomUUID, createHash } from "node:crypto";
import sharp from "sharp";
import assert from "node:assert/strict";
assert.equal(origin, "http://localhost:8787");
const lab = storageLab(),
  { mf } = await runtime({
    port: 8787,
    bindings: testStorage,
    outboundService: lab.outboundService,
  });
const b = await launch(),
  clients = [],
  count = 48;
const hash = (data) => createHash("sha256").update(data).digest("hex");
const round = (n) => Math.round(n);
try {
  const { page: p } = await device(b);
  assert.equal(await enroll(p), 200);
  const call = (route, data) => request(p, "me/" + route, data);
  const id = randomUUID();
  assert.equal(
    (
      await call("album", {
        id,
        name: "Local event",
        date: "2026-12-27",
        type: "Concert",
      })
    ).status,
    200,
  );
  const token = (await call("invite", { id })).body.upload;
  const url = origin + "/api/g/" + id + "/upload/";
  const tasks = [];
  for (let n = 0; n < count; n++) {
    const session = await client.newContext({
      baseURL: url,
      extraHTTPHeaders: { origin, "X-AlbumDays": "1" },
    });
    clients.push(session);
    const file = await sharp("public/photos/coast1.webp")
      .resize(600 + n)
      .jpeg()
      .toBuffer();
    const thumb = await sharp(file).resize(120).jpeg().toBuffer(),
      preview = Buffer.concat([thumb, file]);
    tasks.push(async () => {
      const secret = randomUUID(),
        t = performance.now();
      assert.equal(
        (await session.post("enter", { data: { token } })).status(),
        200,
      );
      const r = await session.post("uploads", {
        data: {
          album: id,
          name: "Photo" + n + ".jpg",
          type: "image/jpeg",
          by: "Guest " + n,
          size: file.length,
          previewSize: preview.length,
          digest: hash(hash(file)),
          secret,
        },
      });
      assert.equal(r.status(), 200);
      const key = (await r.json()).id;
      const put = async (path, data, headers) =>
        (
          await session.put("uploads/" + key + "/" + path, {
            data,
            headers: {
              "X-Upload-Key": secret,
              "Content-Type": "application/octet-stream",
              ...headers,
            },
          })
        ).status();
      assert.equal(
        await put("part/0", file, { "X-Part-Hash": hash(file) }),
        200,
      );
      assert.equal(
        await put("finish", preview, {
          "X-Thumb-Length": String(thumb.length),
        }),
        200,
      );
      assert.equal(hash(lab.objects.get(key)), hash(file));
      return performance.now() - t;
    });
  }
  const start = performance.now(),
    results = await Promise.allSettled(tasks.map((task) => task()));
  const elapsed = round(performance.now() - start);
  const times = results
    .filter((r) => r.status === "fulfilled")
    .map((r) => r.value)
    .sort((a, b) => a - b);
  const files = (await call("library")).body.media;
  console.log({
    guests: count,
    success: times.length,
    files: files.length,
    ms: elapsed,
    median: round(times[23]),
    p95: round(times[45]),
    peakWrites: lab.stats.peak,
  });
  assert.equal(times.length, count);
  assert.equal(files.length, count);
  assert(files.every((f) => f.mirrored && f.source === "guest"));
} finally {
  await Promise.all(clients.map((c) => c.dispose()));
  await b.close();
  await mf.dispose();
}
