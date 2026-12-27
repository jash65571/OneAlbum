import assert from "node:assert/strict";
import { test } from "node:test";
import { runtime } from "./runtime.mjs";
import plan from "../../growth/campaign.json" with { type: "json" };
test("RSS exposes only due notes and points only to public resources", async (t) => {
  const { mf } = await runtime();
  t.after(() => mf.dispose());
  const r = await mf.dispatchFetch("http://localhost:8787/field-notes.xml");
  assert.equal(r.status, 200);
  const text = await r.text();
  assert.equal(
    text.split("<item>").length - 1,
    Math.max(
      0,
      Math.min(
        30,
        Math.floor((Date.now() - Date.parse(plan.start)) / 86400000) + 1,
      ),
    ),
  );
  assert.doesNotMatch(text, /guest\/|library\/|admin\/|#|<script/i);
});
test("measurement rejects unknown fields, ignores opt-outs, and stops at the daily budget", async (t) => {
  const { mf, db } = await runtime();
  t.after(() => mf.dispose());
  const origin = "http://localhost:8787",
    path = origin + "/api/pulse";
  const send = async (v = {}, h = {}) =>
    (
      await mf.dispatchFetch(path, {
        method: "POST",
        headers: {
          "X-AlbumDays": "1",
          "Content-Type": "application/json",
          Origin: origin,
          ...h,
        },
        body: JSON.stringify({
          action: "visit",
          source: "friend",
          page: "guides",
          day: 0,
          ...v,
        }),
      })
    ).status;
  for (const invalid of [
    { page: "guest" },
    { page: "library" },
    { page: "admin" },
    { source: "not-in-list" },
    { referrer: "unsafe" },
    { day: 1 },
    { action: "sign" },
    { page: "guides?secret" },
  ])
    assert.equal(await send(invalid), 400);
  assert.equal(await send({}, { Origin: "https://example.org" }), 403);
  assert.equal(await send({}, { cookie: "private=yes" }), 400);
  assert.equal(await send({}, { "Sec-GPC": "1" }), 204);
  assert.equal(await send({}, { DNT: "1" }), 204);
  const sum = () =>
    db.prepare("SELECT coalesce(sum(total),0) AS n FROM outreach").first("n");
  assert.equal(await sum(), 0);
  assert.equal(await send({ page: "x".repeat(301) }), 413);
  assert.equal(await send(), 204);
  assert.equal(await send(), 204);
  assert.equal(await sum(), 2);
  await db.prepare("UPDATE outreach_budget SET used=3999").run();
  await Promise.all(Array.from({ length: 8 }, () => send()));
  assert.equal(await sum(), 3);
  await db
    .prepare(
      "INSERT INTO outreach (stamp,page,action,source,edition) VALUES(0,'guides','visit','direct',0)",
    )
    .run();
  await (await mf.getWorker()).scheduled({ cron: "*/10 * * * *" });
  assert.equal(await sum(), 3);
});
