// Offline recovery drill. Uses isolated accounts and local objects only.
import { runtime } from "./runtime.mjs";
import { storageLab, testStorage } from "./object-store.mjs";
import { launch, device, enroll, request, origin } from "./support.mjs";
import { readFile } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import assert from "node:assert/strict";
let lab = storageLab();
const isolated = () =>
  runtime({
    port: 8787,
    assets: true,
    bindings: testStorage,
    outboundService: lab.outboundService,
  });
let { mf } = await isolated();
const browser = await launch();
const axe = await readFile(
  new URL(import.meta.resolve("axe-core/axe.min.js")),
  "utf8",
);

async function accessibility(p, surface) {
  const initial = p.viewportSize();
  await p.evaluate(axe);
  for (const width of [320, 390, 768, 1366]) {
    await p.setViewportSize({ width, height: 850 });
    const outcome = await p.evaluate(async () => {
      await document.fonts.ready;
      await new Promise((done) =>
        requestAnimationFrame(() => requestAnimationFrame(done)),
      );
      const result = await window.axe.run({
        runOnly: {
          type: "tag",
          values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"],
        },
      });
      return {
        width: document.documentElement.scrollWidth,
        failures: result.violations.map((v) => [v.id, v.nodes[0]?.target]),
      };
    });
    assert.equal(outcome.width, width, surface + " horizontal overflow");
    assert.deepEqual(
      outcome.failures,
      [],
      surface + " at " + width + "px: " + JSON.stringify(outcome.failures),
    );
  }
  await p.setViewportSize(initial);
  console.log(
    "Automated accessibility and layout checks passed for",
    surface,
    "at 320, 390, 768 and 1366px.",
  );
}
const button = (p, name) => p.getByRole("button", { name, exact: true });
const settings = origin + "/OneAlbum/library/?view=settings",
  site = origin + "/OneAlbum/";
const account = async (width) => {
  const { page: p } = await device(browser, {
    viewport: { width, height: 866 },
    hasTouch: width < 1024,
    reducedMotion: "reduce",
  });
  p.setDefaultTimeout(15000);
  assert.equal(await enroll(p), 200);
  const call = async (route, data) => {
    const r = await request(p, "me/" + route, data);
    assert.equal(r.status, 200, route + " returned " + r.status);
    return r.body;
  };
  return { p, call };
};
try {
  const { p, call } = await account(1366);
  const id = randomUUID(),
    circle = { id: randomUUID(), name: "Faraway", color: "#956445" };
  await call("circle", { circle, previous: [], chosen: [] });
  await call("album", {
    id,
    circle: circle.id,
    name: "Daybreak",
    type: "Trip",
    date: "2026-12-27",
    cloth: ["#755445", "#484587"],
  });
  await call("signature", { id, shape: "Travel", host: "Host" });
  await call("preferences", {
    name: "Organizer",
    grid: "tight",
    theme: "dark",
  });
  const url = site + "library/?album=" + id;
  const review = p.getByRole("switch", { name: "Review guest uploads" });
  await p.goto(url);
  await button(p, "Manage uploads").first().click();
  await review.click();
  await p
    .locator('[aria-label="Review guest uploads"][aria-checked=true]')
    .waitFor();
  const entry = (await call("invite", { id })).upload;
  const guest = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  await guest.goto(
    site + "guest/?album=" + id + "&mode=upload#access=" + entry,
  );
  await button(guest, "Add photos & videos").click();
  const names = ["coast1.webp", "coast2.webp", "coast3.webp"];
  await guest
    .locator(".importSheet input[type=file]")
    .setInputFiles(names.map((n) => "public/photos/" + n));
  await guest.getByLabel("Your name").fill("Maya");
  await button(guest, "Add to album").click();
  await button(guest, "Done").waitFor({ timeout: 60000 });
  const initial = await call("library");
  assert.equal(initial.media.length, 3);
  assert(initial.media.every((m) => m.held && m.mirrored));
  await p.reload();
  await button(p, "Manage uploads").first().click();
  await button(p, "3 awaiting review").click();
  await p.locator(".ownerRow button").first().click();
  await p.locator(".ownerFiles button").first().click();
  await accessibility(p, "guest review");
  await button(p, "Approve 1").click();
  await p.waitForFunction(() => !document.querySelector(".reviewQueue .pill"));
  const published = (await call("library")).media.find((m) => !m.held);
  assert(published);
  await call("favorites", { ids: [published.id], samples: [], value: true });
  await call("details", {
    id: published.id,
    note: "Morning light",
    edits: published.edits,
  });
  const a = (await call("library")).albums[0];
  await call("album", { ...a, cover: published.id });
  await call("files", {
    files: [{ id: initial.media.find((f) => f.id !== published.id).id }],
    books: [],
    action: "trash",
  });
  await p.goto(url);
  await button(p, "Share").first().click();
  await button(p, "View only").click();
  await p.getByLabel("Gallery access").selectOption("preview");
  await p.getByLabel("New link expires in").selectOption("7");
  const preview = p.locator('a[href*="mode=preview"]');
  await preview.waitFor();
  await accessibility(p, "preview invitation");
  if (process.env.ALBUMDAYS_CAPTURE) {
    await p.setViewportSize({ width: 390, height: 844 });
    await p.screenshot({
      path: process.env.ALBUMDAYS_CAPTURE + "/preview-share.png",
    });
  }
  const viewer = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  await viewer.goto(new URL(await preview.getAttribute("href"), site).href);
  await viewer.locator(".previewGuidance").waitFor();
  await viewer.locator(".mediaBtn img").waitFor();
  assert.equal(await viewer.locator(".mediaBtn").count(), 1);
  assert.equal(await viewer.locator(".pickDot").count(), 0);
  assert.equal(
    await viewer
      .getByRole("button", { name: /download|select files/i })
      .count(),
    0,
  );
  await accessibility(viewer, "preview gallery");
  await viewer.locator(".mediaBtn").click();
  await viewer.getByRole("dialog").waitFor();
  assert.equal(await button(viewer, "Download original").count(), 0);
  await viewer.context().close();
  await p.goto(settings);
  const [d] = await Promise.all([
    p.waitForEvent("download"),
    button(p, "Export library").click(),
  ]);
  const bytes = await readFile(await d.path());
  assert(bytes.toString("ascii", 0, 11) === "ALBUMDAYS2\n");
  const header = JSON.parse(
    bytes.subarray(85, 85 + Number(bytes.toString("ascii", 11, 21))).toString(),
  );
  assert.equal(header.media.length, 3);
  assert(!JSON.stringify(header).includes(id));
  assert(
    !/https?:|\/api\/|passkey|token|secret|epoch|recovery|credential/i.test(
      JSON.stringify(header),
    ),
  );
  console.log(
    "Exported",
    bytes.length,
    "bytes without links, private credentials or account IDs.",
  );
  const secret = randomUUID() + randomUUID();
  let transmitted = false;
  const audit = (r) => {
    if (
      r.url().includes(secret) ||
      r.postDataBuffer()?.includes(secret) ||
      Object.values(r.headers()).some((h) => h.includes(secret))
    )
      transmitted = true;
  };
  p.on("request", audit);
  await p
    .getByRole("checkbox", { name: "Password-protect this backup" })
    .check();
  await accessibility(p, "backup protection");
  const pass = p.getByLabel("Backup password", { exact: true }),
    repeat = p.getByLabel("Confirm backup password", { exact: true });
  await pass.fill(secret);
  await repeat.fill(randomUUID());
  await button(p, "Export library").click();
  await p.getByText(/backup passwords don/).waitFor();
  await repeat.fill(secret);
  const [secured] = await Promise.all([
    p.waitForEvent("download"),
    button(p, "Export library").click(),
  ]);
  const protectedCopy = await readFile(await secured.path());
  assert(protectedCopy.toString("ascii", 0, 12) === "ALBUMDAYSE1\n");
  assert(
    !protectedCopy.includes("Morning light") && !protectedCopy.includes(secret),
  );
  assert.equal(await pass.inputValue(), "");
  assert(!transmitted);
  // Discard every source session, storage adapter and database. Recover
  // solely from the archive into independently initialized empty stores.
  await guest.context().close();
  await p.context().close();
  await mf.dispose();
  lab = storageLab();
  const fresh = await isolated();
  mf = fresh.mf;
  const second = await mf.getR2Bucket("PREVIEWS");
  assert.equal((await second.list()).objects.length, 0);
  assert.equal(
    await fresh.db.prepare("SELECT count(*) FROM user").first("count(*)"),
    0,
  );
  assert.equal(lab.objects.size, 0);
  const dst = await account(390);
  await dst.p.goto(settings);
  const load = (file) =>
    dst.p.locator("#transfer input[type=file]").setInputFiles({
      name: "Library.albumdays",
      mimeType: "application/octet-stream",
      buffer: file,
    });
  const status = dst.p.locator("#transfer [role=status]");
  for (const index of [86, bytes.length - 3]) {
    const bad = Buffer.from(bytes);
    bad[index] ^= 1;
    await load(bad);
    await status.filter({ hasText: "damaged" }).waitFor();
    await button(dst.p, "Choose backup")
      .and(dst.p.locator(":enabled"))
      .waitFor();
    assert.equal((await dst.call("library")).albums.length, 0);
    assert.equal(await button(dst.p, "Import library").count(), 0);
  }
  const binary = bytes.subarray(85 + Number(bytes.toString("ascii", 11, 21)));
  for (const modify of [
    (m) => {
      m.albums[0].cover = randomUUID();
    },
    (m) => {
      m.media[0].name = "private/info.jpeg";
    },
    (m) => {
      m.media[1].id = m.media[0].id;
    },
    (m) => {
      m.circles[0].name = [];
    },
    (m) => {
      m.albums[0].cloth = ["#ff0000", "bad"];
    },
    (m) => {
      m.media[1].held = "false";
    },
  ]) {
    const changed = structuredClone(header);
    modify(changed);
    const json = Buffer.from(JSON.stringify(changed));
    const digest = createHash("sha256").update(json).digest("hex");
    const prefix = Buffer.from(
      "ALBUMDAYS2\n" + String(json.length).padStart(10, "0") + digest,
    );
    await load(Buffer.concat([prefix, json, binary]));
    await status.filter({ hasText: /damaged|Invalid file record/ }).waitFor();
    await button(dst.p, "Choose backup")
      .and(dst.p.locator(":enabled"))
      .waitFor();
    assert.equal((await dst.call("library")).circles.length, 0);
    assert.equal(await button(dst.p, "Import library").count(), 0);
  }
  console.log(
    "Rejected six invalid manifests with intact checksums before any import.",
  );
  const local = structuredClone(header);
  local.format = "AlbumDays/1";
  for (const m of local.media) {
    delete m.digest;
    delete m.held;
    delete m.source;
  }
  const legacy = Buffer.from(JSON.stringify(local));
  await load(
    Buffer.concat([
      Buffer.from("ALBUMDAYS1\n" + String(legacy.length).padStart(10, "0")),
      legacy,
      binary,
    ]),
  );
  await status.filter({ hasText: "Earlier browser backup" }).waitFor();
  await dst.p
    .locator("#transfer")
    .getByRole("button", { name: "Cancel", exact: true })
    .click();
  await load(bytes);
  await status.filter({ hasText: "Verified all files" }).waitFor();
  assert.equal((await dst.call("library")).albums.length, 0);
  await button(dst.p, "Import library").click();
  await status
    .filter({ hasText: "Import finished" })
    .waitFor({ timeout: 60000 });
  const result = await dst.call("library"),
    book = result.albums[0];
  assert.equal(book.review, true);
  assert.equal(book.host, "Host");
  assert.equal(book.shape, "Travel");
  assert.deepEqual(book.cloth, ["#755445", "#484587"]);
  assert.equal(result.profile.name, "Organizer");
  assert.equal(result.profile.theme, "dark");
  assert.equal(result.circles[0].id, book.circle);
  assert.equal(result.media.filter((m) => m.held).length, 2);
  assert.equal(result.media.filter((m) => m.trashedAt).length, 1);
  const chosen = result.media.find((m) => m.id === book.cover);
  assert(chosen?.favorite);
  assert.equal(chosen.note, "Morning light");
  for (const m of result.media) {
    assert.equal(m.by, "Maya");
    assert(m.mirrored);
    assert.deepEqual(
      Buffer.from(await (await second.get(m.id + "/original")).arrayBuffer()),
      lab.objects.get(m.id),
    );
    assert.deepEqual(
      lab.objects.get(m.id),
      await readFile("public/photos/" + m.name),
    );
  }
  await accessibility(dst.p, "restored settings");
  await load(bytes);
  await button(dst.p, "Import library").click();
  await status.filter({ hasText: "Import finished" }).waitFor();
  const again = await dst.call("library");
  assert.equal(again.albums.length, 1);
  assert.equal(again.media.length, 3);
  assert.equal(again.circles.length, 1);
  assert.equal(again.profile.reserved, result.profile.reserved);
  console.log(
    "Verified offline restore, held uploads, Trash, metadata, theme, checksums, corrupt-file rejection and idempotent replay.",
  );
  const secure = await account(390);
  secure.p.on("request", audit);
  await secure.p.goto(settings);
  await secure.p.locator("#transfer input[type=file]").setInputFiles({
    name: "Protected.albumdays",
    mimeType: "application/octet-stream",
    buffer: protectedCopy,
  });
  const unlock = secure.p.getByLabel("Unlock backup", { exact: true });
  await unlock.waitFor();
  await accessibility(secure.p, "unlock backup");
  const feedback = secure.p.locator("#transfer [role=status]");
  await unlock.fill(randomUUID());
  await button(secure.p, "Unlock and verify").click();
  await feedback.filter({ hasText: "Wrong backup" }).waitFor();
  assert.equal((await secure.call("library")).albums.length, 0);
  assert.equal(await button(secure.p, "Import library").count(), 0);
  await unlock.fill(secret);
  await button(secure.p, "Unlock and verify").click();
  await feedback.filter({ hasText: "Verified all files" }).waitFor();
  assert.equal((await secure.call("library")).albums.length, 0);
  await button(secure.p, "Import library").click();
  await feedback
    .filter({ hasText: "Import finished" })
    .waitFor({ timeout: 60000 });
  const restored = await secure.call("library");
  assert.equal(restored.albums.length, 1);
  assert.equal(restored.media.length, 3);
  assert.equal(restored.media.filter((m) => m.held).length, 2);
  assert.equal(restored.media.filter((m) => m.trashedAt).length, 1);
  assert.equal(
    restored.media.find((m) => m.id === restored.albums[0].cover).note,
    "Morning light",
  );
  assert.equal(restored.profile.name, "Organizer");
  for (const m of restored.media)
    assert(
      lab.objects.get(m.id).equals(await readFile("public/photos/" + m.name)),
    );
  assert.equal(transmitted, false);
  console.log(
    "Verified protected export, local password handling, wrong-password rejection and byte-identical recovery on a fresh account.",
  );
} finally {
  await browser.close();
  await mf.dispose();
}
