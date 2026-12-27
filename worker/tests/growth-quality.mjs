import fs from "node:fs";
import assert from "node:assert/strict";
import { runtime } from "./runtime.mjs";
import { origin, launch } from "./support.mjs";
import { sites, privateFile } from "../../growth/config.mjs";
const { mf } = await runtime({ port: 8787, assets: true });
const root = origin + "/OneAlbum/";
const b = await launch();
const results = [];
try {
  const ctx = await b.newContext({
    viewport: { width: 390, height: 844 },
    reducedMotion: "reduce",
    deviceScaleFactor: 2,
    isMobile: true,
  });
  await ctx.addInitScript(() => {
    Object.defineProperty(navigator, "globalPrivacyControl", { value: true });
    localStorage.setItem("oa-theme", "light");
  });
  const p = await ctx.newPage();
  const faults = [];
  p.on("request", (r) => {
    const u = new URL(r.url());
    if (
      u.pathname.startsWith("/api/") ||
      (u.protocol.startsWith("http") && u.origin !== origin)
    )
      faults.push(u.pathname);
  });
  p.on("pageerror", (e) => faults.push(e.name + " " + e.message.slice(0, 120)));
  const axe = fs.readFileSync(
    new URL(import.meta.resolve("axe-core/axe.min.js")),
    "utf8",
  );
  let checks = 0;
  for (const path of sites.filter(
    (s) => !s || s.startsWith("guides") || s.startsWith("watch/"),
  )) {
    await p.setViewportSize({ width: 390, height: 844 });
    const url = root + (path ? path + "/" : "");
    assert((await p.goto(url)).ok());
    await p.evaluate(() => document.fonts.ready);
    if (path.startsWith("guides"))
      await p
        .locator(".jIntro img")
        .first()
        .evaluate((i) => i.decode());
    if (!path)
      await p
        .locator(".still img")
        .evaluateAll((items) => Promise.all(items.map((i) => i.decode())));
    await p.evaluate(axe);
    const errors = await p.evaluate(async () => {
      const r = await window.axe.run({
        runOnly: {
          type: "tag",
          values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"],
        },
      });
      return r.violations.map((v) => v.id + " " + v.nodes[0].target);
    });
    if (errors.length) faults.push({ path, errors });
    for (const width of [320, 390, 768, 1024, 1440]) {
      await p.setViewportSize({ width, height: width === 320 ? 690 : 898 });
      const ok = await p.evaluate(
        () =>
          document.body.scrollWidth <= innerWidth + 1 &&
          document.querySelectorAll("main h1").length === 1,
      );
      if (!ok) faults.push({ path, width });
      checks++;
      if (
        process.env.ALBUMDAYS_CAPTURE &&
        [390, 1440].includes(width) &&
        [
          "",
          "guides",
          "watch/photo-qr-sign",
          "guides/qr-code-checker",
          "guides/hochzeitsfotos-qr-code",
        ].includes(path)
      ) {
        if (path === "guides/qr-code-checker")
          await p
            .locator("#worktable")
            .evaluate((x) =>
              x.scrollIntoView({ block: "center", behavior: "instant" }),
            );
        await p.screenshot({
          path:
            process.env.ALBUMDAYS_CAPTURE +
            "/h-view-" +
            (path || "home").replaceAll("/", "-") +
            "-" +
            width +
            ".png",
        });
      }
    }
    results.push({ path, checks: 5 });
  }
  assert.deepEqual(faults, []);
  console.log(
    "Light WCAG scans",
    results.length,
    "layout checks",
    checks,
    "no private API or third-party requests",
  );
  if (process.platform === "win32" || process.env.ALBUMDAYS_CHROME === "1") {
    await p.goto(root + "watch/photo-qr-sign/");
    const movie = p.locator(".screening video");
    let intercepted = 0;
    await p.route("**/notes/22.mp4*", async (route) => {
      if (intercepted++ === 0) await route.abort("failed");
      else await route.continue();
    });
    await movie.evaluate((v) => {
      v.muted = true;
      v.play().catch(() => {});
    });
    await p.waitForFunction(
      () => document.querySelector("video")?.src.startsWith("blob:"),
      null,
      { timeout: 7000 },
    );
    await movie.evaluate(async (v) => {
      await v.play();
      v.currentTime = 8;
    });
    await p.waitForFunction(
      () => document.querySelector("video").currentTime > 8.2,
    );
    assert(intercepted >= 2);
    console.log(
      "An interrupted video recovered through the bounded local playback path and sought past 8s",
    );
  }
  privateFile("quality", { results, checks, at: new Date().toISOString() });
} finally {
  await b.close();
  await mf.dispose();
}
