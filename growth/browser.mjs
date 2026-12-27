import { chromium } from "playwright";
import assert from "node:assert/strict";
import { root, origin, privateFile, guides, plan } from "./config.mjs";
const b = await chromium.launch(
  process.platform === "win32"
    ? { channel: "msedge" }
    : { channel: process.env.ALBUMDAYS_CHROME === "1" ? "chrome" : undefined },
);
try {
  const p = await b.newPage({
    viewport: { width: 390, height: 844 },
    reducedMotion: "reduce",
    extraHTTPHeaders: { "Sec-GPC": "1", DNT: "1" },
  });
  await p.addInitScript(() =>
    Object.defineProperty(navigator, "globalPrivacyControl", { value: true }),
  );
  const faults = [];
  p.setDefaultTimeout(14000);
  p.on("pageerror", (e) => faults.push(e.message.slice(0, 80)));
  p.on("response", (r) => {
    const u = new URL(r.url());
    if (
      (r.status() >= 400 && !u.pathname.includes("/api/")) ||
      u.pathname.startsWith("/api/")
    )
      faults.push(u.pathname + " " + r.status());
  });
  p.on("request", (r) => {
    const u = new URL(r.url());
    if (u.protocol === "https:" && u.origin !== origin)
      faults.push("unexpected third party");
  });
  const out = [];
  for (const g of [{ slug: "" }, ...guides]) {
    const url = root + "guides/" + (g.slug ? g.slug + "/" : "");
    const start = Date.now();
    const res = await p.goto(url, { waitUntil: "domcontentloaded" });
    assert(res.ok());
    await p
      .locator(".jIntro img")
      .first()
      .evaluate((img) => img.decode());
    if (g.tool) await p.locator("fieldset:enabled").waitFor();
    const r = await p.evaluate(() => ({
      width: document.body.scrollWidth,
      lang: document.documentElement.lang,
      total: performance.getEntriesByType("navigation")[0].transferSize,
    }));
    assert(r.width <= 391);
    assert.equal(r.lang, g.lang || "en");
    out.push({ page: g.slug || "guides", elapsed: Date.now() - start, ...r });
    if (g.tool === "space") {
      await p
        .getByRole("spinbutton", { name: "Guests", exact: true })
        .fill("80");
      await p.locator("output").getByText("1,120 MB").waitFor();
    }
    if (g.tool === "sign") {
      await p.getByLabel("Guest link").fill(root + "guides/");
      const dl = p.waitForEvent("download");
      await p.getByRole("button", { name: "Save PNG" }).click();
      assert.equal((await dl).suggestedFilename(), "AlbumDays-sign.png");
    }
    if (plan.posts.some((i) => i.slug === g.slug && i.format === "reel")) {
      await p.locator(".jReel summary").click();
      const duration = await p.locator(".jReel video").evaluate(async (v) => {
        v.muted = true;
        await v.play();
        v.pause();
        return v.duration;
      });
      assert(duration >= 11.9 && duration <= 12.1);
    }
  }
  for (const item of plan.posts.filter((p) => p.format === "reel")) {
    await p.goto(root + "watch/" + item.slug + "/");
    const player = p.locator(".screening video");
    await player.evaluate(async (video) => {
      video.muted = true;
      await video.play();
      video.currentTime = 8;
    });
    await p.waitForFunction(() => {
      const el = document.querySelector(".screening video");
      return el?.currentTime > 8.1 && el.duration > 11.9;
    });
    await player.evaluate((video) => video.pause());
  }
  await p.goto(root + "guides/");
  await p.locator(".jDaily a").first().waitFor();
  await p.locator(".jDaily a").first().click();
  await p.waitForURL(/guides\/.+\/?\?via=(feed|weekly)/);
  await p.locator("article h1").waitFor();
  await p.waitForTimeout(500);
  privateFile("browser", { at: new Date().toISOString(), out, faults });
  assert.deepEqual(faults, []);
  console.log(
    out.length +
      " mobile pages, six videos, calculator, QR export, daily navigation and privacy signals passed",
  );
} finally {
  await b.close();
}
