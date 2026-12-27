// A populated Phase 3 database must survive the upgrade, including ongoing guest transfers.
import { test } from "node:test";
import assert from "node:assert/strict";
import { runtime, migrate } from "./runtime.mjs";

test("Upgrade a populated Phase 3 library, resume a pending transfer and resize at the combined cap", async (t) => {
  const { mf, db } = await runtime({ through: 4 });
  t.after(() => mf.dispose());
  const run = (s) => db.prepare(s).run();
  await db.batch(
    [
      "INSERT INTO user(id,name,email,createdAt,updatedAt,recovery) VALUES('u','Host','host@example.invalid',100,100,'digest')",
      "INSERT INTO session(id,userId,token,expiresAt,createdAt,updatedAt) VALUES('s','u','local',123456789,100,100)",
      "INSERT INTO passkey(id,userId,publicKey,credentialID,counter,deviceType,backedUp,createdAt) VALUES('k','u','local','test',1,'multiDevice',1,100)",
      "INSERT INTO circles(id,owner,name) VALUES('c','u','Trips')",
      "INSERT INTO albums(id,owner,name,date,type,circle,epoch,review) VALUES('a','u','Trip','2026-12-24','Trip','c','old',1)",
      "INSERT INTO media(id,owner,album,name,type,size,previewSize,by,source,date,digest,secret,expiry,epoch,state,held,trashedAt,playback) VALUES ('one','u','a','clip.mp4','video/mp4',4500,30,'Guest','guest',100,'v','test',300,'old','ready',1,NULL,20), ('two','u','a','pic.jpg','image/jpeg',100,10,'Me','library',100,'p','test',300,NULL,'ready',0,200,0), ('three','u','a','movie.mp4','video/mp4',1000,40,'Guest','guest',100,'m','test',300,'old','pending',0,NULL,0)",
      "UPDATE media SET movieSize=100,upload='pending',parts='[1]' WHERE id='three'",
    ].map((s) => db.prepare(s)),
  );
  const tables = [
    "user",
    "session",
    "passkey",
    "albums",
    "circles",
    "media",
    "capacity",
    "maintenance",
  ];
  const snapshot = async () =>
    Promise.all(
      tables.map(
        async (table) =>
          (await db.prepare("SELECT * FROM " + table + " ORDER BY id").all())
            .results,
      ),
    );
  const before = await snapshot();
  await migrate(db, 4);
  const after = await snapshot();
  for (const [index, rows] of before.entries()) {
    assert.equal(rows.length, after[index].length);
    for (const [i, row] of rows.entries()) {
      const current = { ...after[index][i] };
      for (const k of ["restricted", "quarantined"])
        if (k in current) {
          assert.equal(current[k], 0);
          delete current[k];
        }
      assert.deepEqual(current, row, tables[index]);
    }
  }
  assert.equal(
    (await db.prepare("PRAGMA foreign_key_check").all()).results.length,
    0,
  );
  assert.equal(
    (await db.prepare("SELECT COUNT(*) AS n FROM staff").first()).n,
    0,
  );
  assert.equal(
    (await db.prepare("SELECT COUNT(*) AS n FROM orders").first()).n,
    0,
  );
  await run("UPDATE media SET state='ready',held=1 WHERE id='three'");
  const total = async () =>
    (
      await db
        .prepare("SELECT originals+previews AS total FROM capacity")
        .first()
    ).total;
  assert.equal(await total(), 5600 + 30 + 10 + 40 + 20 + 100);
  await run("UPDATE capacity SET originals=7000000000,previews=1999999980");
  await run("UPDATE media SET movieSize=130,previewSize=30 WHERE id='three'");
  assert.equal(await total(), 9000000000);
  await assert.rejects(
    run("UPDATE media SET previewSize=31 WHERE id='three'"),
    /capacity_limit/,
  );
  assert.equal(await total(), 9000000000);
  await run("UPDATE media SET movieSize=0 WHERE id='three'");
  assert.equal(await total(), 8999999870);
  await run("UPDATE media SET playback=130 WHERE id='three'");
  assert.equal(await total(), 9000000000);
  await run("DELETE FROM media WHERE id='three'");
  assert.equal(await total(), 8999998840);
});
