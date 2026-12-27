import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { privateFile, sites, root } from "./config.mjs";
import sources from "./sources.json" with { type: "json" };
const id = process.env.ALBUMDAYS_D1_ID;
assert(/^[a-f0-9-]{36}$/.test(id || ""), "Select the AlbumDays database");
const at = new Date().toISOString();
const day = Math.floor(Date.parse(at) / 86400000);
function read(sql, max = 10000) {
  const r = spawnSync(
    process.execPath,
    [
      "node_modules/cf/bin/cf",
      "d1",
      "query",
      id,
      "--sql",
      sql + " LIMIT " + (max + 1),
    ],
    { encoding: "utf8", maxBuffer: 8000000, timeout: 60000 },
  );
  assert.equal(r.status, 0, "Could not read growth totals");
  const data = JSON.parse(r.stdout),
    out = (Array.isArray(data) ? data[0] : data).results;
  assert(
    Array.isArray(out) && out.length <= max,
    "Unexpected result size. Refusing to publish partial totals.",
  );
  return out;
}
const rows = read(
  "SELECT page,action,source,edition,SUM(total) AS total FROM outreach WHERE stamp BETWEEN " +
    (day - 27) +
    " AND " +
    day +
    " GROUP BY page,action,source,edition ORDER BY page",
);
const daily = read(
  "SELECT stamp,action,SUM(total) AS total FROM outreach WHERE stamp BETWEEN " +
    (day - 56) +
    " AND " +
    day +
    " GROUP BY stamp,action ORDER BY stamp",
  1000,
);
const budgets = read(
  "SELECT stamp,used FROM outreach_budget WHERE stamp BETWEEN " +
    (day - 56) +
    " AND " +
    day +
    " ORDER BY stamp",
  57,
);
for (const x of rows)
  assert(
    sites.includes(x.page) &&
      sources.includes(x.source) &&
      Number.isInteger(x.total),
  );
for (const x of daily)
  assert(
    Number.isInteger(x.stamp) && Number.isInteger(x.total) && x.total <= 4000,
  );
for (const x of budgets)
  assert(
    Number.isInteger(x.stamp) && Number.isInteger(x.used) && x.used <= 4000,
  );
privateFile("totals", { root, at, day, rows, daily, budgets });
console.log(
  "Saved",
  rows.length,
  "grouped rows,",
  daily.length,
  "daily action rows and",
  budgets.length,
  "budget dates privately.",
);
