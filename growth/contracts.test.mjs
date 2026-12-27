import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { plan, day, validate, paths, root, link } from "./config.mjs";
import { networks, bundle, compile, dispatch } from "./distribute.mjs";
const testChannel = {
  org: "org-12345",
  name: "offline-test-account",
  channel: "test-123456",
  board: "board-12345",
  days: [1, 6],
};
const email = {
  service: "email",
  segment: "test-123456",
  from: "editor@example.invalid",
  address: "Isolated contract check only",
  confirmedOptInOnly: true,
  noOverages: true,
  verifiedSender: true,
  days: [7, 14, 21, 28],
};
test("campaign is finite, factual and targets the public allowlist", () => {
  validate();
  const start = Date.parse(plan.start);
  for (let n = 0; n < 32; n++) assert.equal(day(start + 86400000 * (n - 1)), n);
  assert.equal(plan.posts.filter((p) => p.format === "reel").length, 6);
  for (const p of plan.posts)
    assert(paths.includes(link(p.slug, "feed", p.day).split("?")[0]));
});
test("all nine social configurations use public files and one allowlisted destination", () => {
  for (const service of networks) {
    const { rows } = bundle([{ ...testChannel, service }]);
    assert.equal(rows.length, 2);
    for (const r of rows) {
      assert(!r.input.text.includes("#"));
      assert(r.input.text.includes(root));
      assert(r.input.assets[0].video.url.endsWith(".mp4"));
    }
    if (!["youtube", "tiktok"].includes(service))
      for (const p of plan.posts.filter(
        (p) => p.format !== "letter" && p.format !== "reel",
      )) {
        const row = compile(p, { ...testChannel, service });
        assert(row.input.assets[0].image.metadata.altText.includes(p.title));
      }
  }
});
test("recipient, day and content-bound review. Consent and budget guards fail closed", () => {
  const d = { ...testChannel, service: "instagram" };
  const { digest } = bundle([d]);
  assert.notEqual(bundle([{ ...d, days: [1] }]).digest, digest);
  assert.notEqual(bundle([{ ...d, channel: "unapproved" }]).digest, digest);
  assert.throws(() => bundle([d, d]));
  assert.throws(() => bundle([{ ...email, confirmedOptInOnly: false }]));
  assert.throws(() => bundle([{ ...email, noOverages: false }]));
  assert.throws(() => bundle([{ ...d, service: "youtube", days: [2] }]));
  for (const { input } of bundle([email]).rows) {
    assert.equal(input.send, false);
    assert(input.html.includes("{{{RESEND_UNSUBSCRIBE_URL}}}"));
    assert(!input.html.includes("/guest/"));
    assert.equal(input.html.match(/via=newsletter/g).length, 3);
  }
});
test("connection loss or retries cannot silently duplicate a delivery", async () => {
  const dir = mkdtempSync(join(tmpdir(), "field-test-"));
  let count = 0;
  const accept = async () => {
    count++;
    return "local-response";
  };
  const d = { ...testChannel, service: "linkedin" };
  const [first, second] = bundle([d]).rows;
  await assert.rejects(
    dispatch(first, d, dir, async () => {
      throw Error("network interrupted");
    }),
  );
  await assert.rejects(dispatch(first, d, dir, accept));
  const results = await Promise.allSettled([
    dispatch(second, d, dir, accept),
    dispatch(second, d, dir, accept),
  ]);
  assert.equal(
    results.filter((x) => x.status === "fulfilled" && x.value).length,
    1,
  );
  assert.equal(await dispatch(second, d, dir, accept), false);
  assert.equal(count, 1);
});
test("no runtime secrets or approval means no external delivery", () => {
  for (const args of [
    ["growth/distribute.mjs", "--today"],
    ["growth/search.mjs", "--submit"],
  ]) {
    const r = spawnSync(process.execPath, args, { env: {}, encoding: "utf8" });
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /locked|credentials are required/i);
  }
});
