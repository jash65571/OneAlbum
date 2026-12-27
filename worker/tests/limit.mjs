// Run locally. A real, sparse 1 GB MP4 goes through the browser and Worker.
// Keep only B2 part digests in the test adapter to bound memory. Stream the
// complete R2 copy back via the same signed-in browser and check every byte.
import { runtime } from "./runtime.mjs";
import { storageLab, testStorage } from "./object-store.mjs";
import { launch, device, enroll, request, origin } from "./support.mjs";
import { readFile, open, mkdtemp, rmdir, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID, createHash } from "node:crypto";
import assert from "node:assert/strict";

const lab = storageLab({ hashOnly: true }),
  { mf } = await runtime({
    port: 8787,
    assets: true,
    bindings: testStorage,
    outboundService: lab.outboundService,
  });
const root = await mkdtemp(join(tmpdir(), "albumdays-limit-")),
  file = join(root, "full.mp4");
const browser = await launch(),
  size = 1000000000,
  chunk = 8388608;
const hash = (b) => createHash("sha256").update(b).digest("hex");
try {
  const src = await readFile("public/photos/fireworks.mp4"),
    f = await open(file, "wx+");
  const parts = [];
  try {
    const pad = Buffer.alloc(8);
    pad.writeUInt32BE(size - src.length);
    pad.write("free", 4);
    await f.write(src);
    await f.write(pad);
    await f.truncate(size);
    for (let pos = 0; pos < size; pos += chunk) {
      const bytes = Buffer.alloc(Math.min(size - pos, chunk));
      await f.write(
        Buffer.from(String(pos)),
        0,
        String(pos).length,
        pos + bytes.length - 24,
      );
      assert.equal(
        (await f.read(bytes, 0, bytes.length, pos)).bytesRead,
        bytes.length,
      );
      parts.push(hash(bytes));
    }
  } finally {
    await f.close();
  }
  const { page: p } = await device(browser);
  p.setDefaultTimeout(20000);
  assert.equal(await enroll(p), 200);
  const id = randomUUID(),
    call = (r, d) => request(p, "me/" + r, d);
  assert.equal(
    (
      await call("album", {
        id,
        name: "Boundary",
        type: "Trip",
        date: "2026-12-27",
      })
    ).status,
    200,
  );
  await p.goto(origin + "/OneAlbum/library/?album=" + id);
  await p
    .getByRole("button", { name: "Add files", exact: true })
    .first()
    .click();
  await p.locator(".importSheet input[type=file]").setInputFiles(file);
  const start = performance.now();
  await p.getByRole("button", { name: "Add to album", exact: true }).click();
  await p
    .getByRole("button", { name: "Done", exact: true })
    .waitFor({ timeout: 600000 });
  const ms = Math.round(performance.now() - start);
  const lib = (await call("library")).body;
  assert.equal(
    lib.media.length,
    1,
    await p.locator(".queueFile small").innerText(),
  );
  const item = lib.media[0];
  assert.equal(lib.profile.reserved, size);
  assert.equal(item.mirrored, true);
  assert.equal(item.digest, hash(parts.join("")));
  assert.deepEqual(lab.objects.get(item.id).hashes, parts);
  console.log({ bytes: size, ms, parts: parts.length, MBps: size / ms / 1000 });
  const result = await p.evaluate(
    async ({ id, chunk }) => {
      const t = performance.now(),
        r = await fetch("/api/me/files/" + id + "/original");
      if (!r.ok) throw Error("Download " + r.status);
      const reader = r.body.getReader(),
        data = new Uint8Array(chunk),
        hashes = [];
      let used = 0,
        count = 0;
      const add = async () => {
        hashes.push(
          Array.from(
            new Uint8Array(
              await crypto.subtle.digest("SHA-256", data.subarray(0, used)),
            ),
            (v) => v.toString(16).padStart(2, "0"),
          ).join(""),
        );
        used = 0;
      };
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        for (let off = 0; off < value.length;) {
          const n = Math.min(value.length - off, chunk - used);
          data.set(value.subarray(off, off + n), used);
          used += n;
          off += n;
          count += n;
          if (used === chunk) await add();
        }
      }
      if (used) await add();
      return { hashes, count, ms: Math.round(performance.now() - t) };
    },
    { id: item.id, chunk },
  );
  assert.equal(result.count, size);
  assert.deepEqual(result.hashes, parts);
  const blocked = await call("uploads", {
    name: "overflow.jpg",
    album: id,
    by: "Owner",
    type: "image/jpeg",
    size: 1,
    previewSize: 1,
    secret: randomUUID(),
    digest: hash("overflow"),
  });
  assert.equal(blocked.status, 409);
  console.log({ downloadMs: result.ms, exact: true, overflow: blocked.status });
} finally {
  await browser.close();
  await mf.dispose();
  await unlink(file).catch(() => {});
  await rmdir(root);
}
