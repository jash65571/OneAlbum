// Browser drill using temporary D1 and a virtual authenticator. No production grants.
import { runtime } from "./runtime.mjs";
import { launch, device, enroll, request, origin } from "./support.mjs";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
const { db, mf } = await runtime({
  port: 8787,
  assets: true,
  bindings: { STAFF_MODE: "enabled" },
});
const b = await launch(),
  base = origin + "/OneAlbum/";
const axe = await readFile(
  new URL(import.meta.resolve("axe-core/axe.min.js")),
  "utf8",
);
const issues = [],
  faults = [];
const user = async (signed = true) => {
  const { page: p } = await device(b, {
    reducedMotion: "reduce",
    viewport: { width: 390, height: 890 },
  });
  p.on("pageerror", (e) => faults.push(e.message.slice(0, 150)));
  p.on("console", (m) => {
    if (m.type() === "error" && /content.security.policy/i.test(m.text()))
      faults.push(m.text().slice(0, 150));
  });
  p.setDefaultTimeout(12000);
  if (signed) assert.equal(await enroll(p), 200);
  return p;
};
async function audit(p, view) {
  await p.evaluate(axe);
  for (const width of [320, 390, 768, 1366]) {
    await p.setViewportSize({ width, height: 890 });
    const result = await p.evaluate(async () => {
      await document.fonts.ready;
      await new Promise((done) =>
        requestAnimationFrame(() => requestAnimationFrame(done)),
      );
      const result = await window.axe.run({
        runOnly: {
          type: "tag",
          values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
        },
      });
      return {
        w: document.documentElement.scrollWidth,
        v: result.violations.map((v) => [
          v.id,
          v.nodes[0]?.target,
          v.nodes[0]?.failureSummary?.slice(0, 145),
        ]),
      };
    });
    if (result.w !== width || result.v.length)
      issues.push([view, width, result]);
    if (process.env.ALBUMDAYS_CAPTURE && (width === 390 || width === 1366))
      await p.screenshot({
        path: process.env.ALBUMDAYS_CAPTURE + "/" + view + "-" + width + ".png",
        fullPage: true,
      });
  }
  console.log("Layout and axe", view, "320, 390, 768, 1366");
}
const btn = (p, name) => p.getByRole("button", { name, exact: true });
try {
  const p = await user(),
    a = await user(),
    g = await user(false),
    visitor = await user(false);
  const id = randomUUID();
  const staff = (await request(a, "me/library")).body.profile.id;
  await db.prepare("INSERT INTO staff VALUES(?,'admin',0)").bind(staff).run();
  await request(p, "me/album", {
    id,
    name: "Glen",
    date: "2026-12-27",
    type: "Trip",
  });
  const invitation = (await request(p, "me/invite", { id })).body;
  await g.goto(
    base + "guest/?album=" + id + "&mode=upload#access=" + invitation.upload,
  );
  await btn(g, "Report this album").click();
  await g.getByLabel("Details").fill("Please review this album.");
  await audit(g, "guest-report");
  await btn(g, "Send request").click();
  const code = await g.locator(".caseCode").innerText();
  assert.equal(code.length, 43);
  await a.goto(base + "admin/");
  await a
    .getByText(/Report abuse.*open/)
    .first()
    .click();
  await audit(a, "staff");
  await btn(a, "Read and respond").click();
  await a.getByLabel("Reply").fill("We have revoked the invitation.");
  await btn(a, "Send reply").click();
  await a.getByText("We have revoked the invitation.").waitFor();
  await a.keyboard.press("Escape");
  await a.getByRole("dialog").waitFor({ state: "detached" });
  const albums = btn(a, "albums");
  await albums.click();
  await a.locator('button[aria-pressed="true"]').and(albums).waitFor();
  // A support case also contains the album UUID. Only the album's own
  // summary identifies the intended row, especially during a tab transition.
  const summary = a
    .locator(".opsBoard details > summary")
    .filter({ hasText: id });
  await summary.click();
  const selected = a
    .locator(".opsBoard details[open]")
    .filter({ has: a.locator("summary").filter({ hasText: id }) });
  await btn(selected, "Revoke all invitations").click();
  await a.getByLabel("Reason for the audit log").fill("Case reviewed");
  await btn(a, "Confirm action").click();
  await a.getByText(/Recorded/).waitFor();
  assert.equal((await request(g, "g/" + id + "/upload/library")).status, 403);
  await visitor.goto(base + "support/");
  await visitor.getByLabel("Details").waitFor();
  await audit(visitor, "support");
  await visitor.getByLabel("Private request code").fill(code);
  await btn(visitor, "Open request").click();
  await visitor.getByText("We have revoked the invitation.").waitFor();
  await visitor.getByLabel("Details").fill("A question about my album.");
  const outgoing = visitor.waitForResponse((r) =>
    r.url().endsWith("/api/support/create"),
  );
  await btn(visitor, "Send request").click();
  const response = await outgoing;
  if (!response.ok())
    throw Error(
      "Support failed: " +
        response.status() +
        " " +
        (await response.json()).error,
    );
  await visitor
    .locator(".caseCode,.serviceForm [role=alert]")
    .first()
    .waitFor();
  if (!(await visitor.locator(".caseCode").count()))
    throw Error(await visitor.getByRole("alert").first().innerText());
  await p.goto(base + "library/?view=settings#billing");
  await p.getByText(/Paid checkout is closed/).waitFor();
  await btn(p, "Passkeys and signed-in devices").click();
  await p
    .getByText(/This session/)
    .first()
    .waitFor();
  await p.getByText("Recent security activity", { exact: true }).click();
  await p
    .locator(".personalHistory")
    .getByText("Passkey added", { exact: true })
    .waitFor();
  await audit(p, "settings");
  const [dl] = await Promise.all([
    p.waitForEvent("download"),
    btn(p, "Download account data").click(),
  ]);
  assert.equal(dl.suggestedFilename(), "AlbumDays-account.json");
  await p.goto(base + "support/");
  await p.getByLabel("Details").fill("Please check my new album.");
  await btn(p, "Send request").click();
  await p.getByText(/Request received/).waitFor();
  await p.goto(base + "pricing/");
  await btn(p, "Annual").click();
  await p.getByText("$36.00 / year", { exact: true }).waitFor();
  await audit(p, "pricing");
  for (const page of ["refunds", "acceptable-use", "privacy", "terms"]) {
    await p.goto(base + page + "/");
    await p.locator("h1").waitFor();
    await audit(p, page);
  }
  // Hold an authenticated response while the other tab signs out. Neither
  // the panel nor its data may reappear when the delayed response arrives.
  let release, arrived;
  const resume = new Promise((r) => {
    release = r;
  });
  const held = new Promise((r) => {
    arrived = r;
  });
  await a.route(
    "**/api/me/admin",
    async (route) => {
      const response = await route.fetch();
      arrived();
      await resume;
      await route.fulfill({ response });
    },
    { times: 1 },
  );
  await btn(a, "Refresh").click();
  await held;
  const delivered = a.waitForResponse((r) => r.url().endsWith("/api/me/admin"));
  await a.evaluate(() => {
    const chan = new BroadcastChannel("albumdays-cloud");
    chan.postMessage("logout");
    chan.close();
  });
  try {
    await a.getByText(/Session locked/).waitFor();
  } finally {
    release();
  }
  await (await delivered).finished();
  await a.evaluate(
    () =>
      new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
  );
  assert.equal(await a.locator(".opsBoard").count(), 0);
  assert(await a.getByText(/Session locked/).isVisible());
  console.log("Delayed operations response discarded after lock.");
  assert.deepEqual(faults, []);
  assert.deepEqual(issues, []);
  console.log(
    "Guest report, staff response, revocation, private tracking, signed and anonymous support, account export and pricing passed.",
  );
} finally {
  await b.close();
  await mf.dispose();
}
