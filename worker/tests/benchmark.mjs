// Use only a local build and disposable object storage, even if release
// credentials are present in the environment. No live load testing.
import { runtime } from "./runtime.mjs";
import { storageLab, testStorage } from "./object-store.mjs";
import { launch, device, enroll, request, origin } from "./support.mjs";
import { webkit, firefox } from "@playwright/test";
import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";
import { readFile, writeFile, mkdtemp, unlink, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { unzipSync } from "fflate";
import sharp from "sharp";
const lab = storageLab();
const { mf, db } = await runtime({
  port: 8787,
  assets: true,
  bindings: testStorage,
  outboundService: lab.outboundService,
});
const root = await mkdtemp(join(tmpdir(), "albumdays-test-")),
  large = join(root, "large.mp4");
const browsers = [];
const hash = (b) => createHash("sha256").update(b).digest("hex");
const button = (p, name) => p.getByRole("button", { name, exact: true });
const now = () => Math.round(performance.now());
const clips = process.argv.includes("--all-browsers");
try {
  const browser = await launch();
  browsers.push(browser);
  if (clips) {
    browsers.push(await webkit.launch());
    browsers.push(await firefox.launch());
  }
  const { page: owner } = await device(browser);
  assert.equal(await enroll(owner), 200);
  const call = (path, data) => request(owner, "me/" + path, data);
  const a = {
    id: randomUUID(),
    name: "Media regression",
    type: "Trip",
    date: "2026-12-01",
  };
  assert.equal((await call("album", a)).status, 200);
  const token = (await call("invite", { id: a.id })).body.upload;
  const albumURL = origin + "/OneAlbum/library/?album=" + a.id;
  const invite =
    origin + "/OneAlbum/guest/?album=" + a.id + "&mode=upload#access=" + token;
  const choose = async (p, files, guest = true) => {
    await button(p, guest ? "Add photos & videos" : "Add files")
      .first()
      .click();
    await p.locator(".importSheet input[type=file]").setInputFiles(files);
  };
  const add = async (p) => button(p, "Add to album").click();
  const done = async (p) => {
    await button(p, "Done").waitFor({ timeout: 150000 });
    const status = await p.locator(".queueFile small").allTextContents();
    assert.ok(
      status.every((s) => s === "Added"),
      JSON.stringify(status),
    );
    await button(p, "Done").click();
  };
  const guests = await Promise.all(
    [390, 768, 1366].map(async (width, index) => {
      const guest = await (browsers[index] || browser).newPage({
        viewport: { width, height: 840 },
        hasTouch: index < 2,
      });
      guest.setDefaultTimeout(20000);
      await guest.goto(invite);
      const files = await Promise.all(
        Array.from({ length: 8 }, async (_, i) => {
          const n = index * 8 + i;
          const buffer = await sharp("public/photos/coast1.webp")
            .resize(550 + n)
            .jpeg({ quality: 85 })
            .toBuffer();
          return {
            name: "guest-" + n + ".jpg",
            mimeType: "image/jpeg",
            buffer,
          };
        }),
      );
      await choose(guest, files);
      await guest.getByLabel("Your name").fill("Guest " + index);
      return { guest, files };
    }),
  );
  await owner.goto(albumURL);
  lab.faults.write = 1;
  const start = now();
  await Promise.all(
    guests.map(async ({ guest }) => {
      await add(guest);
      await done(guest);
    }),
  );
  const elapsed = now() - start;
  const media = (await call("library")).body.media;
  assert.equal(media.length, 24);
  assert.ok(
    media.every((m) => m.mirrored && m.source === "guest" && !m.failed),
  );
  const files = guests.flatMap((g) => g.files);
  const total = files.reduce((n, f) => n + f.buffer.length, 0);
  for (const f of files)
    assert.equal(
      hash(lab.objects.get(media.find((m) => m.name === f.name).id)),
      hash(f.buffer),
    );
  console.log(
    "Concurrent uploads",
    JSON.stringify({
      browsers: clips
        ? ["Chromium family", "WebKit", "Firefox"]
        : ["Chromium family"],
      files: 24,
      bytes: total,
      elapsed,
      peakParallelStorageWrites: lab.stats.peak,
    }),
  );
  await owner.bringToFront();
  await owner.locator(".tile").nth(23).waitFor({ timeout: 30000 });
  console.log("Owner synced without refresh in", now() - start, "ms");
  await button(owner, "Download all").waitFor();
  let disconnected = false;
  await owner.route("**/files/*/original", async (route) => {
    if (!disconnected) {
      disconnected = true;
      await route.abort("connectionreset");
    } else await route.continue();
  });
  const exportStart = now();
  const [download] = await Promise.all([
    owner.waitForEvent("download", { timeout: 60000 }),
    button(owner, "Download all").click(),
  ]);
  const zip = unzipSync(await readFile(await download.path()));
  assert.equal(Object.keys(zip).length, 24);
  for (const [name, bytes] of Object.entries(zip))
    assert.equal(
      hash(bytes),
      hash(files.find((f) => f.name === name.slice(4)).buffer),
    );
  assert(disconnected);
  console.log("ZIP after network interruption", now() - exportStart, "ms");
  const src = await readFile("public/photos/fireworks.mp4"),
    size = 136000000;
  const free = Buffer.alloc(size - src.length);
  free.writeUInt32BE(free.length);
  free.write("free", 4);
  await writeFile(large, src);
  await writeFile(large, free, { flag: "a" });
  await choose(owner, [large], false);
  let paused = false,
    drop = 0,
    zeroes = 0;
  const parts = [];
  let resume;
  const started = new Promise((r) => {
    resume = r;
  });
  await owner.route("**/uploads/*/part/*", async (route) => {
    const index = Number(route.request().url().split("/").at(-1));
    parts.push(index);
    if (index === 0) zeroes++;
    if (index === 1 && !paused) {
      paused = true;
      resume();
      await new Promise((resolve) => setTimeout(resolve, 1200));
      return route.abort("connectionreset").catch(() => {});
    }
    if (index === 3 && drop === 0) {
      drop++;
      return route.abort("connectionreset");
    }
    if (index >= 5 && index < 10) await new Promise((r) => setTimeout(r, 250));
    return route.continue();
  });
  const before = now();
  await add(owner);
  await Promise.race([
    started,
    button(owner, "Done")
      .waitFor({ timeout: 60000 })
      .then(() => assert.fail("Early finish")),
  ]);
  await button(owner, "Pause upload").click();
  await button(owner, "Resume upload").waitFor();
  assert.equal(
    (
      await db
        .prepare(
          "SELECT count(*) n FROM media WHERE state='pending' AND json_array_length(parts)=1",
        )
        .first()
    ).n,
    1,
  );
  // A reload loses all JS memory and file handles. Reselecting must use D1's committed part cursor.
  await owner.reload();
  await choose(owner, [large], false);
  await add(owner);
  await done(owner);
  const duration = now() - before;
  assert.equal(zeroes, 1);
  assert.equal(drop, 1);
  const item = (await call("library")).body.media.find((m) => m.size === size);
  assert(item?.mirrored && !item.failed);
  const existing = lab.objects.get(item.id);
  assert.equal(
    hash(existing),
    createHash("sha256").update(src).update(free).digest("hex"),
  );
  const full = await owner.request.get(
    origin + "/api/me/files/" + item.id + "/original",
    { timeout: 60000 },
  );
  assert.equal(hash(await full.body()), hash(existing));
  console.log(
    "Resumed video",
    JSON.stringify({
      size,
      elapsed: duration,
      MBps: size / 1000 / duration,
      attempts: parts.length,
      part0: zeroes,
      drop,
      exact: true,
    }),
  );
} finally {
  await Promise.all(browsers.map((b) => b.close()));
  await mf.dispose();
  await unlink(large).catch(() => {});
  await rmdir(root);
}
