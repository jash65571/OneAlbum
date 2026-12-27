// Disposable end-to-end checks. Never follow a decoded address on the web.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import jsQR from "jsqr";
import { runtime } from "./runtime.mjs";
import { storageLab, testStorage } from "./object-store.mjs";
import { device, enroll, launch, origin, request } from "./support.mjs";

const lab = storageLab();
const { mf } = await runtime({
  port: 8787,
  assets: true,
  bindings: testStorage,
  outboundService: lab.outboundService,
});
const browser = await launch();
const button = (p, name) => p.getByRole("button", { name, exact: true });
const home = origin + "/OneAlbum/";
const issues = [];
try {
  const { page: host, context } = await device(browser, {
    reducedMotion: "reduce",
  });
  assert.equal(await enroll(host), 200);
  const album = {
    id: randomUUID(),
    name: "Studio afternoon",
    type: "Trip",
    date: "2026-11-01",
  };
  assert.equal((await request(host, "me/album", album)).status, 200);
  const owner = (await request(host, "me/library")).body.profile.id;
  const library = home + "library/?album=" + album.id;
  const phone = await browser.newPage({
    viewport: { width: 375, height: 812 },
    isMobile: true,
    hasTouch: true,
    reducedMotion: "reduce",
  });
  const second = await context.newPage();
  for (const p of [host, phone, second]) {
    p.setDefaultTimeout(18000);
    p.on("pageerror", (e) => issues.push(e.name));
    p.on("request", (r) => {
      if (r.url().includes(owner) || r.url().includes("#access="))
        issues.push("private URL");
      if (
        p === phone &&
        (r.url().includes("/api/me/") || r.url().includes("/api/pulse"))
      )
        issues.push("guest boundary");
    });
  }
  await host.goto(library);
  await button(host, "Share").first().click();
  const href = await host
    .getByRole("link", { name: "Open guest page" })
    .getAttribute("href");
  await button(host, "Heart").click();
  await button(host, "Save QR").click();
  const file = host.waitForEvent("download");
  await host.getByRole("button", { name: /^PNG/ }).click();
  const png = await readFile(await (await file).path());
  const { data, info } = await sharp(png)
    .resize(1200)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const code = jsQR(new Uint8ClampedArray(data), info.width, info.height);
  assert(
    code &&
      code.data.endsWith(href) &&
      href.includes("#access=") &&
      href.includes("mode=upload"),
    "QR must match the upload capability",
  );
  const address = new URL(code.data);
  assert.equal(address.origin, process.env.NEXT_PUBLIC_CLOUD_ORIGIN || origin);
  // Substitute only the origin so the disposable invitation never leaves localhost.
  const invite = origin + address.pathname + address.search + address.hash;
  let drop = true;
  await phone.route("**/upload/enter", (r) =>
    drop ? ((drop = false), r.abort("internetdisconnected")) : r.continue(),
  );
  await phone.goto(invite);
  await button(phone, "Retry").waitFor();
  await phone.evaluate(() => window.dispatchEvent(new Event("online")));
  await button(phone, "Add photos & videos").waitFor();
  assert(!drop);
  const stall = async (r) => r.abort("connectionreset");
  await phone.route("**/upload/library*", stall);
  await phone.evaluate(() => window.dispatchEvent(new Event("online")));
  await phone.locator(".syncIssue").waitFor();
  await phone.unroute("**/upload/library*", stall);
  await button(phone, "Retry").click();
  await phone.locator(".syncIssue").waitFor({ state: "detached" });
  await button(phone, "Add photos & videos").click();
  // A locally encoded, metadata-free 128 by 96 SMPTE test chart.
  const chart = await readFile(
    new URL("./fixtures/bars.heic", import.meta.url),
  );
  await phone
    .locator(".importSheet input[type=file]")
    .setInputFiles({
      name: "bars.heic",
      mimeType: "image/heic",
      buffer: chart,
    });
  await button(phone, "Add to album").click();
  await button(phone, "Done").waitFor({ timeout: 60000 });
  assert.deepEqual(await phone.locator(".queueFile small").allTextContents(), [
    "Added",
  ]);
  const media = (await request(host, "me/library")).body.media;
  assert.equal(media.length, 1);
  const [item] = media;
  assert(item.mirrored && !item.failed && item.source === "guest");
  assert.deepEqual([item.info.width, item.info.height], [128, 96]);
  const original = await host.request.get(
    origin + "/api/me/files/" + item.id + "/original",
  );
  assert(
    (await original.body()).equals(chart),
    "HEIC bytes must survive upload",
  );
  const preview = await host.request.get(
    origin + "/api/me/files/" + item.id + "/preview",
  );
  const jpeg = await sharp(await preview.body()).metadata();
  assert(jpeg.format === "jpeg" && jpeg.width === 128 && jpeg.height === 96);
  console.log(
    "Signed heart QR, offline entry, retry, same-origin HEIC preview and byte-exact download passed.",
  );
  await second.goto(library);
  await second.locator(".mediaBtn").first().waitFor();
  await request(host, "me/invite", { id: album.id, reset: true });
  await phone.evaluate(() => window.dispatchEvent(new Event("online")));
  await phone.getByRole("heading", { name: "Album unavailable" }).waitFor();
  // A real second tab must stop showing private items as the first signs out.
  await host.goto(home + "library/?view=settings");
  await button(host, "Sign out").click();
  await second
    .getByText("Sign in with a passkey", { exact: true })
    .first()
    .waitFor();
  assert.equal(await second.locator(".mediaBtn").count(), 0);
  assert.equal((await request(second, "me/library")).status, 401);
  assert.deepEqual(issues, []);
  console.log(
    "Reset link closed the guest view. Owner sign-out removed the library across tabs.",
  );
} finally {
  await browser.close();
  await mf.dispose();
}
