import { runtime } from "./runtime.mjs";
import assert from "node:assert/strict";
import { origin, device, launch, enroll } from "./support.mjs";
import { readFileSync } from "node:fs";
import guides from "../../growth/guides.json" with { type: "json" };
import { firefox, webkit } from "playwright";
const { db, mf } = await runtime({ port: 8787, assets: true });
const root = origin + "/OneAlbum/";
const b = await launch();
try {
  const events = [],
    problems = [],
    a = await device(b, { reducedMotion: "reduce" });
  const p = a.page;
  p.setDefaultTimeout(9000);
  assert.equal(await enroll(p), 200);
  p.on("pageerror", (e) => problems.push(e.message.slice(0, 130)));
  p.on("request", (r) => {
    if (r.url() === origin + "/api/pulse")
      events.push({ headers: r.headers(), data: r.postDataJSON() });
  });
  p.on("response", (r) => {
    if (
      r.status() >= 400 &&
      (!r.url().includes("/api/") || r.url().endsWith("/pulse"))
    )
      problems.push(new URL(r.url()).pathname + " " + r.status());
  });
  const path = root + "guides/wedding-photo-qr-code/?via=social&day=1";
  await p.goto(path);
  await p
    .waitForResponse((r) => r.url().endsWith("/pulse"), { timeout: 1800 })
    .catch(() => {});
  await p.getByRole("button", { name: "Create an album" }).first().click();
  await p.getByLabel("Album name").fill("Never include this in metrics");
  await p.getByRole("button", { name: "Create album", exact: true }).click();
  await p.waitForURL(/library\/\?album=/);
  await p.waitForTimeout(350);
  const report = await db.prepare("SELECT * FROM outreach").all();
  assert.deepEqual(report.results.map((r) => r.action).sort(), [
    "created",
    "start",
    "visit",
  ]);
  assert(
    report.results.every(
      (r) => r.total === 1 && r.source === "social" && r.edition === 1,
    ),
  );
  for (const r of events) {
    assert(!r.headers.cookie && !r.headers.referer && !r.headers.authorization);
    assert.deepEqual(Object.keys(r.data).sort(), [
      "action",
      "day",
      "page",
      "source",
    ]);
  }
  assert(!JSON.stringify(events).includes("Never include"));
  const count = events.length;
  for (const page of [
    "admin/",
    "guest/?album=como&mode=upload",
    "guides/?token=private",
    "guides/#private",
  ]) {
    await p.goto(root + page);
    await p.waitForTimeout(250);
  }
  assert.equal(events.length, count);
  const axe = readFileSync(
    new URL(import.meta.resolve("axe-core/axe.min.js")),
    "utf8",
  );
  await p.addInitScript(() => {
    Object.defineProperty(navigator, "globalPrivacyControl", { value: true });
    localStorage.setItem("oa-theme", "dark");
  });
  let checks = 0;
  for (const item of [{ slug: "" }, ...guides]) {
    await p.goto(root + "guides/" + (item.slug ? item.slug + "/" : ""));
    await p.evaluate(axe);
    for (const width of [320, 768, 1366]) {
      await p.setViewportSize({ width, height: 900 });
      const errors = await p.evaluate(async () => {
        await document.fonts.ready;
        const r = await window.axe.run({
          runOnly: {
            type: "tag",
            values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"],
          },
        });
        return [
          ...r.violations.map((v) => v.id + " " + v.nodes[0].target),
          ...(document.body.scrollWidth > innerWidth + 1 ? ["overflow"] : []),
        ];
      });
      checks++;
      if (errors.length) problems.push([item.slug, width, errors]);
    }
  }
  assert.equal(events.length, count);
  assert.deepEqual(problems, []);
  console.log(
    "Cloud conversion from public guide to saved album verified. No cookies, referrers, private screens or GPC traffic. Accessibility checks",
    checks,
  );
  if (process.argv.includes("--platforms"))
    for (const type of [firefox, webkit]) {
      const browser = await type.launch();
      try {
        const p = await browser.newPage({
          viewport: { width: 390, height: 850 },
        });
        p.setDefaultTimeout(10000);
        await p.goto(root + "guides/event-photo-storage/");
        await p.locator("fieldset:enabled").waitFor();
        await p
          .getByRole("spinbutton", { name: "Guests", exact: true })
          .fill("80");
        await p.locator("output").getByText("1,120 MB").waitFor();
        await p.goto(root + "guides/photo-qr-sign/");
        await p
          .getByLabel("Guest link")
          .fill("https://example.org/#private-example");
        await p.locator("canvas").first().waitFor();
        await p.getByRole("button", { name: "Save PNG" }).waitFor();
        const dl = p.waitForEvent("download");
        await p.getByRole("button", { name: "Save PNG" }).click();
        assert((await dl).suggestedFilename().endsWith(".png"));
        console.log(type.name() + " calculator and QR download passed");
      } finally {
        await browser.close();
      }
    }
} finally {
  await b.close();
  await mf.dispose();
}
