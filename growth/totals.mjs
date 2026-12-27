import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { privateFile, sites } from "./config.mjs";
import sources from "./sources.json" with { type: "json" };
const id = process.env.ALBUMDAYS_D1_ID;
assert(/^[a-f0-9-]{36}$/.test(id || ""), "Select the AlbumDays database");
const q =
  "SELECT page, action, source, edition, SUM(total) AS total FROM outreach WHERE stamp>=CAST(unixepoch()/86400 AS INTEGER)-27 GROUP BY page, action, source, edition ORDER BY page LIMIT 10001";
const r = spawnSync(
  process.execPath,
  ["node_modules/cf/bin/cf", "d1", "query", id, "--sql", q],
  { encoding: "utf8", maxBuffer: 4000000 },
);
assert.equal(r.status, 0, "Could not read growth totals");
const data = JSON.parse(r.stdout);
const rows = (Array.isArray(data) ? data[0] : data).results;
assert(
  Array.isArray(rows) && rows.length <= 10000,
  "Large result. Reduce reporting range.",
);
for (const x of rows)
  assert(
    sites.includes(x.page) &&
      sources.includes(x.source) &&
      Number.isInteger(x.total),
  );
privateFile("totals", { at: new Date().toISOString(), rows });
console.log(
  "Saved " + rows.length + " grouped rows to the private report folder",
);
