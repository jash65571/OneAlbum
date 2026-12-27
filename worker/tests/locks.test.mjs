import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { runtime } from "./runtime.mjs";
import { launch, enroll, device, request } from "./support.mjs";

test("Production defaults independently deny staff and billing even with a stale database role", async (t) => {
  const { db, mf } = await runtime({ port: 8787 });
  t.after(() => mf.dispose());
  const b = await launch();
  t.after(() => b.close());
  const p = (await device(b)).page;
  assert.equal(await enroll(p), 200);
  const call = (path, data) => request(p, "me/" + path, data);
  const id = (await call("library")).body.profile.id;
  await db.prepare("INSERT INTO staff VALUES(?,'admin',0)").bind(id).run();
  assert.deepEqual((await request(p, "support/availability")).body, {
    staffed: false,
  });
  assert.deepEqual((await request(p, "health/pilot")).body, { ok: true });
  const state = (await call("billing")).body;
  for (const k of ["operator", "enabled", "portal"])
    assert.equal(state[k], false);
  assert.equal(state.mode, "off");
  assert.equal((await call("admin")).status, 403);
  assert.equal(
    (await call("admin/list", { view: "users", offset: 0, search: "" })).status,
    403,
  );
  assert.equal(
    (
      await call("admin/change", {
        action: "freeze",
        id: randomUUID(),
        reason: "Local test",
      })
    ).status,
    403,
  );
  assert.equal((await call("admin/finance", {})).status, 403);
  for (const path of ["checkout", "portal", "billing/renew"]) {
    assert.equal((await call(path, {})).status, 503);
  }
  assert.equal(
    await db.prepare("SELECT COUNT(*) FROM orders").first("COUNT(*)"),
    0,
  );
});
test("Ticket pagination belongs to one account and a full public budget leaves no partial ticket", async (t) => {
  const { db, mf } = await runtime({ port: 8787 });
  t.after(() => mf.dispose());
  const b = await launch();
  t.after(() => b.close());
  const p = (await device(b)).page,
    q = (await device(b)).page;
  assert.equal(await enroll(p), 200);
  assert.equal(await enroll(q), 200);
  const id = (await request(p, "me/library")).body.profile.id;
  await db.batch(
    Array.from({ length: 52 }, () =>
      db
        .prepare(
          "INSERT INTO tickets (id,owner,category,status,created,updated) VALUES(?,?,'Privacy request','open',1,1)",
        )
        .bind(randomUUID(), id),
    ),
  );
  const all = [];
  let cursor = "";
  do {
    const page = await request(p, "me/tickets" + cursor);
    assert.equal(page.status, 200);
    all.push(...page.body.items.map((t) => t.id));
    cursor = page.body.next ? "?before=" + page.body.next : "";
    if (cursor)
      assert.deepEqual(
        (await request(q, "me/tickets" + cursor)).body.items,
        [],
      );
  } while (cursor);
  assert.equal(new Set(all).size, 52);
  assert.equal(all.length, 52);
  const dayEnd = (Math.floor(Date.now() / 86400000) + 1) * 86400000;
  const ticket = () =>
    request(p, "me/tickets", {
      text: "Please help me.",
      category: "Technical help",
    });
  assert.equal((await ticket()).status, 200);
  await db
    .prepare("UPDATE limits SET requests=350 WHERE ends=? AND requests=1")
    .bind(dayEnd)
    .run();
  assert.equal((await ticket()).status, 429);
  assert.equal(
    (await db.prepare("SELECT COUNT(*) n FROM tickets").first()).n,
    53,
  );
});
