import { test } from "node:test";
import assert from "node:assert/strict";
import { runtime } from "./runtime.mjs";
import { launch, device, enroll, request } from "./support.mjs";
import { randomUUID } from "node:crypto";
test("Isolated passkey accounts, album permissions and guest invitations", async (t) => {
  const { mf, db } = await runtime({ port: 8787 });
  t.after(() => mf.dispose());
  const browser = await launch();
  t.after(() => browser.close());
  const owner = (await device(browser)).page,
    other = (await device(browser)).page;
  assert.equal(await enroll(owner), 200);
  assert.equal(await enroll(other), 200);
  const call = (url, data) => request(owner, "me/" + url, data);
  const id = randomUUID(),
    album = {
      id,
      name: "First album",
      date: "2026-09-24",
      type: "Trip",
      cloth: ["#990000", "#770055"],
    };
  assert.equal((await call("album", album)).status, 200);
  const first = await call("library");
  assert.equal(first.body.albums.length, 1);
  await t.test(
    "Changing accounts cannot mix library pages or redirect a write",
    async () => {
      const pin = { "X-AlbumDays-Library": first.body.profile.id };
      const since = first.body.profile.id + "." + first.body.profile.revision;
      const result = await request(owner, "me/library?delta=1", undefined, {
        ...pin,
        "X-AlbumDays-Revision": since,
      });
      assert.deepEqual(result.body, { unchanged: true });
      assert.equal(
        (await request(other, "me/library?after=" + id, undefined, pin)).status,
        401,
      );
      assert.equal(
        (await request(other, "me/album", { ...album, id: randomUUID() }, pin))
          .status,
        401,
      );
      assert.equal((await request(other, "me/library")).body.albums.length, 0);
      assert.equal(
        (await request(owner, "me/library?after=" + id, undefined, pin)).status,
        200,
      );
    },
  );
  assert.equal(first.body.albums[0].epoch, undefined);
  assert.deepEqual((await request(other, "me/library")).body.albums, []);
  assert.equal(
    (await request(other, "me/album", { ...album, version: 1 })).status,
    409,
  );
  assert.equal((await request(other, "me/invite", { id })).status, 409);
  const circle = { id: randomUUID(), name: "Family", color: "#445566" };
  assert.equal(
    (await call("circle", { circle, previous: [], chosen: [id] })).status,
    200,
  );
  assert.equal((await call("library")).body.albums[0].circle, circle.id);
  const link = (await call("invite", { id })).body;
  const guest = await browser.newPage();
  await guest.goto("http://localhost:8787/api/test");
  const route = "g/" + id + "/upload/";
  assert.equal((await request(guest, "me/library")).status, 401);
  assert.equal(
    (await request(guest, route + "enter", { token: link.view })).status,
    403,
  );
  assert.equal(
    (await request(guest, route + "enter", { token: link.upload })).status,
    200,
  );
  assert.deepEqual((await request(guest, route + "library")).body.media, []);
  assert.equal(
    (await call("guest-access", { id, enabled: false })).status,
    200,
  );
  assert.equal(
    (await request(guest, route + "library")).body.albums[0].uploadsPaused,
    true,
  );
  assert.equal((await call("invite", { id, reset: true })).status, 200);
  assert.equal((await request(guest, route + "library")).status, 403);
  const books = [{ id }],
    del = { action: "trash", books, files: [] };
  const moved = await call("files", del);
  assert.equal(moved.status, 200);
  assert.equal((await call("files", del)).status, 409);
  assert.equal(
    (
      await call("files", {
        ...del,
        action: "restore",
        books: [{ id, trashedAt: moved.body.when }],
      })
    ).status,
    200,
  );
  assert.equal((await call("remove-circle", { id: circle.id })).status, 200);
  const spare = await device(browser);
  await spare.context.addCookies(await owner.context().cookies());
  await spare.page.goto("http://localhost:8787/api/test");
  const opts = await request(
    spare.page,
    "auth/passkey/generate-register-options",
  );
  assert.equal(
    opts.body.user.name,
    "AlbumDays " + first.body.profile.id.slice(0, 6),
  );
  assert.equal(opts.body.user.displayName, opts.body.user.name);
  assert.equal(await enroll(spare.page), 200);
  assert.equal(
    (await request(spare.page, "me/library")).body.profile.id,
    first.body.profile.id,
  );
  assert.equal(
    (
      await db
        .prepare("SELECT count(*) AS n FROM passkey WHERE userId=?")
        .bind(first.body.profile.id)
        .first()
    ).n,
    2,
  );
  const recovery = await call("recovery", {});
  assert.equal(recovery.status, 200);
  assert.equal(
    (await request(other, "me/access")).body.recent.some(
      (e) => e.action === "Recovery code created",
    ),
    false,
  );
  await t.test(
    "A failed passkey insert preserves the code, previous passkeys and active sessions",
    async () => {
      await db
        .prepare(
          "CREATE TRIGGER test_lost_insert BEFORE INSERT ON passkey BEGIN SELECT RAISE(ABORT,'test_failure'); END",
        )
        .run();
      try {
        const firstTry = (await device(browser)).page;
        assert.notEqual(await enroll(firstTry, recovery.body.code), 200);
        assert.equal((await call("library")).body.profile.recovery, 1);
        assert.equal((await call("access")).body.keys.length, 2);
        assert.equal((await request(spare.page, "me/library")).status, 200);
      } finally {
        await db.prepare("DROP TRIGGER test_lost_insert").run();
      }
    },
  );
  const transfer = (await device(browser)).page;
  assert.equal(await enroll(transfer, recovery.body.code), 200);
  await t.test(
    "A delayed second claim cannot add another credential once recovery commits",
    async () => {
      const claim = await db
        .prepare(
          "SELECT credential,owner FROM key_intents WHERE owner=? AND digest IS NOT NULL",
        )
        .bind(first.body.profile.id)
        .first();
      assert(claim);
      await assert.rejects(
        db
          .prepare(
            "INSERT INTO passkey(id,userId,credentialID,publicKey,counter,deviceType,backedUp,createdAt) VALUES(?,?,?,'test',0,'multiDevice',1,123)",
          )
          .bind(randomUUID(), claim.owner, claim.credential)
          .run(),
        /expired_key_change/,
      );
      // Expiration and cleanup must never turn a delayed change into an initial enrollment.
      await db
        .prepare("DELETE FROM key_intents WHERE credential=?")
        .bind(claim.credential)
        .run();
      await assert.rejects(
        db
          .prepare(
            "INSERT INTO passkey(id,userId,credentialID,publicKey,counter,deviceType,backedUp,createdAt) VALUES(?,?,?,'test',0,'multiDevice',1,123)",
          )
          .bind(randomUUID(), claim.owner, claim.credential)
          .run(),
        /expired_key_change/,
      );
      assert.equal((await request(spare.page, "me/library")).status, 401);
      const verified = await request(transfer, "me/access");
      assert.equal(verified.body.keys.length, 1);
      assert.equal(verified.body.sessions.length, 1);
      for (const action of [
        "Account recovered",
        "Signed in",
        "Passkey added",
        "Recovery code created",
      ])
        assert(verified.body.recent.some((e) => e.action === action));
      for (const e of verified.body.recent) {
        assert.deepEqual(Object.keys(e).sort(), ["action", "at"]);
        assert(Number.isSafeInteger(e.at) && e.at > 0);
      }
    },
  );
  assert.equal((await request(transfer, "me/library")).body.albums[0].id, id);
  assert.equal((await call("library")).status, 401);
  assert.equal(
    (
      await db
        .prepare("SELECT count(*) AS n FROM passkey WHERE userId=?")
        .bind(first.body.profile.id)
        .first()
    ).n,
    1,
  );
  const retry = (await device(browser)).page;
  assert.notEqual(await enroll(retry, recovery.body.code), 200);
  assert.equal((await db.prepare("SELECT count(*) n FROM user").first()).n, 2);
});
