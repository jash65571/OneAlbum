import { runtime } from "./runtime.mjs";
import assert from "node:assert/strict";
import { origin, device, launch, enroll } from "./support.mjs";
import { readFileSync } from "node:fs";
import guides from "../../growth/guides.json" with { type: "json" };
import { firefox, webkit } from "playwright";
const { db, mf } = await runtime({ port: 8787, assets: true });
const root = origin + "/OneAlbum/";
import plan from "../../growth/campaign.json" with { type: "json" };
import { featured } from "../../growth/editions.mjs";
const films = plan.posts.filter((v) => v.format === "reel");
const b = await launch();

async function proof(p) {
  const leaks = [];
  const marker = "invitation-not-for-network";
  const source = "https://example.invalid/upload/#" + marker;
  p.on("request", (r) => {
    if (
      r.url().startsWith("https://example.invalid") ||
      r.url().includes(marker) ||
      r.postData()?.includes(marker)
    )
      leaks.push(r.method());
  });
  await p.goto(root + "guides/photo-qr-sign/");
  await p.getByLabel("Guest link").fill(source);
  await p.locator("canvas").first().waitFor();
  const dl = p.waitForEvent("download");
  await p.getByRole("button", { name: "Save PNG" }).click();
  const file = await dl;
  assert.equal(file.suggestedFilename(), "AlbumDays-sign.png");
  const data = readFileSync(await file.path());
  await p.goto(root + "guides/qr-code-checker/");
  const expected = p.getByLabel("Expected link"),
    fileInput = p.getByLabel("Photo or screenshot");
  const click = () => p.getByRole("button", { name: "Check code" }).click();
  await fileInput.setInputFiles({
    name: "sample.png",
    mimeType: "image/png",
    buffer: data,
  });
  await expected.fill(source);
  await click();
  await p.getByText(/^Exact match/).waitFor();
  await expected.fill(source + "-changed");
  await click();
  await p.getByText(/^Different link/).waitFor();
  await fileInput.setInputFiles({
    name: "broken.png",
    mimeType: "image/png",
    buffer: Buffer.from([0, 1, 2]),
  });
  await click();
  await p.getByText(/^Cannot read this file/).waitFor();
  await p.getByRole("button", { name: "Clear", exact: true }).click();
  assert.equal(await expected.inputValue(), "");
  assert.deepEqual(leaks, []);
  console.log(
    "QR export, exact match, mismatch, damaged file, clearing and privacy checks passed",
  );
}

try {
  const events = [],
    ownerReads = [],
    problems = [],
    a = await device(b, { reducedMotion: "reduce" });
  const p = a.page;
  p.setDefaultTimeout(9000);
  assert.equal(await enroll(p), 200);
  p.on("pageerror", (e) => problems.push(e.message.slice(0, 130)));
  p.on("request", (r) => {
    if (r.url().startsWith(origin + "/api/me/library"))
      ownerReads.push(r.url());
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
  assert.equal(
    ownerReads.length,
    0,
    "Public reading fetched the private library",
  );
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
  await proof(p);
  await p.goto(root + "guides/partners/?token=private#secret");
  for (const role of ["photographer", "venue", "planner", "creator"]) {
    await p.getByLabel("Your role").selectOption(role);
    const file = p.waitForEvent("download");
    await p.getByRole("button", { name: "Save client checklist" }).click();
    const text = readFileSync(await (await file).path(), "utf8");
    assert(!/token=|#secret|\/guest\/|\/library\//.test(text));
    assert.equal(text.split("?via=" + role).length, 7);
  }
  await p.goto(root + "guides/event-printables/");
  await p.getByLabel("Event date").fill("2028-03-01");
  const calendar = p.waitForEvent("download");
  await p.getByRole("button", { name: "Save calendar file" }).click();
  const ics = readFileSync(await (await calendar).path(), "utf8");
  assert.equal(ics.split("BEGIN:VEVENT").length, 4);
  assert(ics.includes("DATE:20280227"));
  assert(ics.includes("DATE:20280308"));
  console.log("All four public partner kits and leap year calendar passed");
  for (const days of [0, 29, 30, 37, 393, 394, 790]) {
    const t = Date.parse(plan.start) + days * 86400000 + 1000;
    const ctx = await b.newContext();
    try {
      const sample = await ctx.newPage();
      await sample.clock.setFixedTime(new Date(t));
      await sample.addInitScript(() =>
        Object.defineProperty(navigator, "globalPrivacyControl", {
          value: true,
        }),
      );
      await sample.goto(root + "guides/");
      await sample
        .locator(".jDaily h2")
        .getByText(featured(t).title, { exact: true })
        .or(sample.locator(".jDaily h2").filter({ hasText: featured(t).title }))
        .first()
        .waitFor({ timeout: 6000 });
      if (days >= 30) {
        await sample.locator(".jBack summary").click();
        assert.equal(await sample.locator(".jBack h3").count(), 6);
      }
    } finally {
      await ctx.close();
    }
  }
  console.log("Daily, weekly and archive time travel passed");
  for (const path of [
    "guides/",
    ...guides.map((g) => "guides/" + g.slug + "/"),
    ...films.map((f) => "watch/" + f.slug + "/"),
  ]) {
    const item = { slug: path };
    await p.goto(root + path);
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
        await proof(p);
        console.log(type.name() + " calculator and proof passed");
      } finally {
        await browser.close();
      }
    }
} finally {
  await b.close();
  await mf.dispose();
}
