// Run on one trusted, persistent scheduler. External sends require their own reviewed release.
import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";
const env = process.env;
assert(!env.CI, "Do not put distribution credentials in a public workflow.");
const failures = [];
function run(name, args) {
  const r = spawnSync(process.execPath, args, {
    stdio: ["ignore", "ignore", "ignore"],
    timeout: 240000,
  });
  if (r.status !== 0) failures.push(name);
  return r.status === 0;
}
const live = run("public crawl", ["growth/audit.mjs", "--live"]);
const valid = run("campaign tests", ["--test", "growth/contracts.test.mjs"]);
if (env.GSC_REFRESH_TOKEN || env.GSC_ACCESS_TOKEN || env.BING_WEBMASTER_KEY)
  run("webmaster data", ["growth/search.mjs"]);
if (env.ALBUMDAYS_D1_ID) run("daily totals", ["growth/totals.mjs"]);
if (env.ALBUMDAYS_RELEASE_FILE && valid && live) {
  run("authorized distribution", ["growth/distribute.mjs", "--today"]);
  if (new Date().getUTCDay() === 1 && env.BUFFER_API_KEY)
    run("social metrics", ["growth/distribute.mjs", "--metrics"]);
}
run("review", ["growth/review.mjs"]);
run("opportunity research", ["growth/agent/run.mjs"]);
if (failures.length)
  throw Error(
    "Inspect these stages privately before retrying. " + failures.join(", "),
  );
console.log(
  "Completed configured stages. Review the receipts and private reports for provider status.",
);
