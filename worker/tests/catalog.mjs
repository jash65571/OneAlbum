// Synthetic metadata only. This benchmark is local, opens no file and makes
// no storage request. Run separately from the other tests that own port 8787.
import { runtime } from "./runtime.mjs";
import { launch, device, enroll, origin } from "./support.mjs";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { build } from "esbuild";
const size = 10000,
  album = randomUUID();
const { mf, db } = await runtime({ port: 8787 });
const b = await launch();
try {
  const { page } = await device(b);
  assert.equal(await enroll(page), 200);
  const api = async (route, data) => {
    const result = await page.request.fetch(origin + "/api/me/" + route, {
      method: data ? "POST" : "GET",
      headers: { Origin: origin, "X-AlbumDays": "1" },
      data,
    });
    assert.equal(result.status(), 200);
    return result.json();
  };
  await api("album", {
    id: album,
    name: "Catalog",
    type: "Trip",
    date: "2026-10-01",
  });
  const owner = (await api("library")).profile.id;
  const rows = Array.from({ length: size }, () => [
    randomUUID(),
    randomUUID().replaceAll("-", "").slice(0, 22),
  ]);
  const seed =
    "INSERT INTO media(id,owner,album,name,type,size,previewSize,by,source,date,digest,secret,expiry,state,info) SELECT json_extract(value,'$[0]'),?,?,'file-'||json_extract(value,'$[0]')||'.jpg','image/jpeg',120,40,'Guest','guest',1,json_extract(value,'$[0]'),'test',0,'ready',json_object('fingerprint',json_extract(value,'$[1]')) FROM json_each(?)";
  for (let i = 0; i < size; i += 250)
    await db
      .prepare(seed)
      .bind(owner, album, JSON.stringify(rows.slice(i, i + 250)))
      .run();
  const start = performance.now();
  let data = await api("library"),
    requests = 1,
    bytes = Buffer.byteLength(JSON.stringify(data));
  const profile = data.profile;
  const items = [...data.media];
  while (data.next) {
    data = await api("library?after=" + data.next);
    requests++;
    bytes += Buffer.byteLength(JSON.stringify(data));
    items.push(...data.media);
  }
  const full = performance.now() - start;
  assert.equal(items.length, size);
  await api("details", { id: rows[101][0], edits: 0, note: "One change" });
  const t = performance.now(),
    delta = await api(
      "library?delta=1&since=" + owner + "." + profile.revision,
    ),
    elapsed = performance.now() - t;
  assert.equal(delta.delta, true);
  assert.equal(delta.media.length, 1);
  assert.equal(delta.media[0].note, "One change");
  const built = await build({
    entryPoints: ["components/similar.ts"],
    format: "iife",
    globalName: "matchFrames",
    bundle: true,
    write: false,
  });
  await page.addScriptTag({ content: built.outputFiles[0].text });
  const scan = await page.evaluate((rows) => {
    const start = performance.now();
    const found = window.matchFrames.similar(rows);
    return { duration: performance.now() - start, groups: found.length };
  }, items);
  console.log(
    JSON.stringify({
      size,
      requests,
      bytes,
      full,
      deltaBytes: Buffer.byteLength(JSON.stringify(delta)),
      deltaMs: elapsed,
      scan,
    }),
  );
} finally {
  await b.close();
  await mf.dispose();
}
