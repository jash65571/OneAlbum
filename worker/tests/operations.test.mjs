import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";
import { runtime } from "./runtime.mjs";
import { launch, device, enroll, request, origin } from "./support.mjs";
test("Operations, abuse handling and private account data", async (t) => {
  const { mf, db } = await runtime({
    port: 8787,
    bindings: { STAFF_MODE: "enabled" },
  });
  t.after(() => mf.dispose());
  const b = await launch();
  t.after(() => b.close());
  const mk = async (role) => {
    const { page: p } = await device(b);
    assert.equal(await enroll(p), 200);
    const call = (u, d, h) => request(p, "me/" + u, d, h);
    const { id } = (await call("library")).body.profile;
    if (role)
      await db.prepare("INSERT INTO staff VALUES(?,?,0)").bind(id, role).run();
    return { id, call, p };
  };
  const owner = await mk(),
    admin = await mk("admin"),
    support = await mk("support"),
    finance = await mk("finance"),
    other = await mk();
  const guest = (await device(b)).page;
  await guest.goto(origin + "/api/test");
  const album = randomUUID();
  const file = {
    album,
    type: "image/jpeg",
    name: "private.jpg",
    by: "Guest",
    size: 123,
    secret: randomUUID(),
    previewSize: 10,
    digest: createHash("sha256").update(album).digest("hex"),
  };
  assert.equal(
    (
      await owner.call("album", {
        id: album,
        name: "Private wedding",
        type: "Family",
        date: "2026-11-10",
      })
    ).status,
    200,
  );
  const link = (await owner.call("invite", { id: album })).body;
  const entry = "g/" + album + "/upload/";
  assert.equal(
    (await request(guest, entry + "enter", { token: link.upload })).status,
    200,
  );
  const list = (u, view) =>
    u.call("admin/list", { view, search: "", offset: 0 });
  const act = (u, action, id) =>
    u.call("admin/change", { action, reason: "Case investigation", id });
  await t.test(
    "Staff scopes, no privilege escalation, no staff recovery or private library browsing",
    async () => {
      assert.equal((await owner.call("admin")).status, 403);
      assert.equal((await admin.call("admin")).status, 200);
      assert.equal((await list(support, "payments")).status, 403);
      assert.equal((await list(finance, "albums")).status, 403);
      assert.equal((await act(support, "signout", owner.id)).status, 403);
      assert.equal((await act(admin, "restrict", support.id)).status, 409);
      assert.equal((await admin.call("recovery", {})).status, 409);
      const rows = (await list(admin, "albums")).body.rows;
      assert.equal(rows[0].id, album);
      for (const key of ["epoch", "name", "host", "cover"])
        assert(!Object.hasOwn(rows[0], key));
      for (const row of (await list(admin, "users")).body.rows)
        for (const key of ["email", "recovery", "name", "token"])
          assert(!Object.hasOwn(row, key));
      assert.equal((await admin.call("invite", { id: album })).status, 409);
      assert.equal(
        (
          await admin.call("admin/list", {
            view: "session",
            offset: 0,
            search: "",
          })
        ).status,
        400,
      );
    },
  );
  await t.test(
    "Support conversation requires the correct account or private capability, with conflict checks",
    async () => {
      const note = {
        text: "I would like to review access.",
        category: "Privacy request",
        album,
      };
      assert.equal((await other.call("tickets", note)).status, 404);
      const { id } = (await owner.call("tickets", note)).body;
      assert(id);
      assert.equal((await other.call("tickets/reply", { id })).status, 404);
      assert.equal((await finance.call("admin/thread", { id })).status, 403);
      assert.equal(
        (await support.call("admin/thread", { id })).body.messages[0].body,
        note.text,
      );
      const r = await Promise.all(
        ["Acknowledged.", "Please retry."].map((text) =>
          support.call("admin/thread", { id, text, version: 1 }),
        ),
      );
      assert.deepEqual(r.map((x) => x.status).sort(), [200, 409]);
      assert.equal(
        (await owner.call("tickets/reply", { id })).body.messages.length,
        2,
      );
      const rec = await request(guest, entry + "report", {
        category: "Report abuse",
        text: "Something is wrong here.",
      });
      assert.equal(rec.status, 200);
      const { secret } = rec.body;
      assert.equal(
        (await request(guest, "support/thread", { secret })).body.ticket.album,
        album,
      );
      assert.equal(
        (await owner.call("tickets/reply", { id: rec.body.id })).status,
        404,
      );
      assert.equal(
        (await request(guest, "support/thread", { secret: "a".repeat(43) }))
          .status,
        404,
      );
      const saved = await db
        .prepare("SELECT secret FROM tickets WHERE id=?")
        .bind(rec.body.id)
        .first();
      assert.notEqual(saved.secret, secret);
      assert.equal(
        (
          await request(guest, entry + "report", {
            ...note,
            media: randomUUID(),
          })
        ).status,
        400,
      );
    },
  );
  await t.test(
    "Anonymous challenges expire, reject bots and cannot be consumed twice",
    async () => {
      const { token } = (await request(guest, "support/challenge")).body;
      const msg = {
        category: "Technical help",
        text: "Gallery is not opening.",
        token,
      };
      assert.equal(
        (await request(guest, "support/create", { ...msg, trap: "spam" }))
          .status,
        400,
      );
      assert.equal(
        (
          await request(guest, "support/create", {
            ...msg,
            text: "Link #access=secret",
          })
        ).status,
        400,
      );
      await new Promise((resolve) => setTimeout(resolve, 1100));
      const result = await Promise.all(
        [1, 2].map(() => request(guest, "support/create", msg)),
      );
      assert.deepEqual(result.map((x) => x.status).sort(), [200, 409]);
      const bad = (await request(guest, "support/challenge")).body.token;
      await db.prepare("UPDATE challenge SET expires=0").run();
      assert.equal(
        (await request(guest, "support/create", { ...msg, token: bad })).status,
        409,
      );
    },
  );
  await t.test(
    "Freeze revokes existing links, rejects pending publication and reopening never resurrects them",
    async () => {
      const job = await request(guest, entry + "uploads", file);
      assert.equal(job.status, 200);
      assert.equal((await act(admin, "freeze", album)).status, 200);
      assert.equal((await request(guest, entry + "library")).status, 403);
      assert.equal((await owner.call("invite", { id: album })).status, 409);
      await assert.rejects(
        db
          .prepare("UPDATE media SET state='ready' WHERE album=?")
          .bind(album)
          .run(),
        /unavailable/,
      );
      assert.equal((await act(admin, "unfreeze", album)).status, 200);
      assert.equal(
        (await request(guest, entry + "enter", { token: link.upload })).status,
        403,
      );
      assert.equal((await owner.call("invite", { id: album })).status, 200);
    },
  );
  await t.test(
    "Emergency switches are checked atomically and audited, a second operator cannot overwrite a stale change",
    async () => {
      const change = (value, revision) =>
        admin.call("admin/change", {
          action: "uploads",
          value,
          revision,
          reason: "Operations drill",
        });
      assert.equal((await change(false, 0)).status, 200);
      assert.equal((await change(true, 0)).status, 409);
      assert.equal(
        (await owner.call("uploads", { ...file, digest: "b".repeat(64) }))
          .status,
        409,
      );
      assert.equal((await change(true, 1)).status, 200);
      assert.equal(
        (
          await db
            .prepare(
              "SELECT count(*) AS n FROM audit WHERE action='staff.uploads.off'",
            )
            .first()
        ).n,
        1,
      );
    },
  );
  await t.test(
    "Account export excludes credentials and private staff records, last key cannot be removed",
    async () => {
      const d = (await owner.call("export", {})).body.data;
      assert.equal(d.requests.length, 2);
      assert.equal(d.account[0].id, owner.id);
      assert.doesNotMatch(
        JSON.stringify(d),
        /recovery|session_token|passkey\.invalid|Case investigation/,
      );
      const access = (await owner.call("access")).body;
      assert(access.sessions[0].current);
      assert.equal(
        (
          await owner.call("sessions/remove", {
            id: access.keys[0].id,
            kind: "passkey",
          })
        ).status,
        409,
      );
      assert.equal(
        (
          await other.call("sessions/remove", {
            id: access.sessions[0].id,
            kind: "session",
          })
        ).status,
        409,
      );
      assert.equal(
        (
          await owner.call("sessions/remove", {
            id: access.sessions[0].id,
            kind: "session",
          })
        ).status,
        409,
      );
    },
  );
  await t.test(
    "Long account exports finish across pages and reject stolen or changed continuations",
    async () => {
      await db
        .prepare(
          "WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<637) INSERT INTO audit(at,actor,action) SELECT ?,?, 'check.'||i FROM n",
        )
        .bind(Date.now(), owner.id)
        .run();
      let cursor;
      const entries = [];
      do {
        const r = await owner.call("export", { cursor });
        assert.equal(r.status, 200);
        if (!cursor) {
          const next = r.body.next;
          assert(next);
          assert.equal(
            (await other.call("export", { cursor: next })).status,
            403,
          );
          assert.equal(
            (await owner.call("export", { cursor: next.replace(".1.", ".3.") }))
              .status,
            403,
          );
        }
        entries.push(
          ...r.body.data.security
            .map((v) => v.action)
            .filter((a) => a.startsWith("check.")),
        );
        cursor = r.body.next;
      } while (cursor);
      assert.equal(entries.length, 637);
      assert.equal(new Set(entries).size, 637);
    },
  );
  await t.test(
    "Account restriction ends sessions, keeps export and appeal, denies new uploads and shares",
    async () => {
      assert.equal((await act(admin, "restrict", owner.id)).status, 200);
      assert.equal((await owner.call("library")).status, 401);
      await owner.p.evaluate(async () => {
        const headers = {
          "Content-Type": "application/json",
          "X-AlbumDays": "1",
        };
        const options = await fetch(
          "/api/auth/passkey/generate-authenticate-options",
          { headers },
        );
        const key = await navigator.credentials.get({
          publicKey: PublicKeyCredential.parseRequestOptionsFromJSON(
            await options.json(),
          ),
        });
        await fetch("/api/auth/passkey/verify-authentication", {
          method: "POST",
          headers,
          body: JSON.stringify({ response: key.toJSON() }),
        });
      });
      assert.equal((await owner.call("library")).body.profile.restricted, true);
      assert.equal((await owner.call("invite", { id: album })).status, 403);
      assert.equal((await owner.call("uploads", file)).status, 403);
      assert.equal(
        (
          await owner.call("tickets", {
            category: "Appeal",
            text: "Please review my restriction.",
          })
        ).status,
        200,
      );
      assert.equal((await owner.call("export", {})).status, 200);
      assert.equal((await act(admin, "release", owner.id)).status, 200);
    },
  );
  await t.test(
    "Old support conversations expire in bounded cleanup and alerts recover",
    async () => {
      const now = Date.now(),
        worker = await mf.getWorker();
      await db
        .prepare("UPDATE tickets SET updated=? WHERE category='Appeal'")
        .bind(now - 2 * 86400000)
        .run();
      for (let i = 0; i < 3; i++)
        await worker.scheduled({ cron: "*/10 * * * *" });
      assert.equal((await request(guest, "health")).status, 503);
      await db
        .prepare(
          "UPDATE tickets SET status='closed',updated=? WHERE category='Appeal'",
        )
        .bind(now - 91 * 86400000)
        .run();
      await worker.scheduled({ cron: "*/10 * * * *" });
      assert.equal((await request(guest, "health")).status, 200);
      assert.equal((await request(guest, "health/pilot")).status, 503);
      assert.equal(
        (
          await db
            .prepare("SELECT count(*) n FROM tickets WHERE category='Appeal'")
            .first()
        ).n,
        0,
      );
      assert.equal(
        (
          await db
            .prepare(
              "SELECT count(*) n FROM messages WHERE ticket NOT IN (SELECT id FROM tickets)",
            )
            .first()
        ).n,
        0,
      );
    },
  );
  await t.test(
    "Combined storage admits the last exact reservation once, refuses an extra byte and releases both copies",
    async () => {
      const capacity = await db.prepare("SELECT * FROM capacity").first();
      const book = randomUUID();
      await other.call("album", {
        id: book,
        name: "At capacity",
        type: "Trip",
        date: "2026-12-27",
      });
      const insert = (size) =>
        db
          .prepare(
            "INSERT INTO media (id,owner,album,name,type,size,previewSize,by,source,date,digest,secret,expiry,playback) VALUES (?,?,?,'clip.mp4','video/mp4',?,10,'Me','library',0,?,'s',0,12)",
          )
          .bind(randomUUID(), other.id, book, size, randomUUID())
          .run();
      await db
        .prepare("UPDATE capacity SET originals=7500000000,previews=999999978")
        .run();
      await assert.rejects(insert(500000001), /capacity_limit/);
      await insert(500000000);
      assert.equal(
        (
          await db
            .prepare("SELECT originals+previews total FROM capacity")
            .first()
        ).total,
        9000000000,
      );
      await assert.rejects(insert(1), /capacity_limit/);
      await db.prepare("DELETE FROM media WHERE album=?").bind(book).run();
      assert.equal(
        (await db.prepare("SELECT previews FROM capacity").first()).previews,
        999999978,
      );
      await db
        .prepare("UPDATE capacity SET originals=?,previews=?")
        .bind(capacity.originals, capacity.previews)
        .run();
    },
  );
  await t.test(
    "Public help requests hit a bounded rate ceiling and oversized input never opens a ticket",
    async () => {
      const deny = await request(guest, "support/create", {
        text: "x".repeat(34000),
      });
      assert.equal(deny.status, 413);
      const attempts = [];
      for (let i = 0; i < 22; i++)
        attempts.push((await request(guest, "support/challenge")).status);
      assert(attempts.includes(429));
    },
  );
  await t.test(
    "Locked payments, staff freshness and account deletion cascade",
    async () => {
      assert.equal((await other.call("billing")).body.mode, "off");
      assert.equal((await other.call("checkout", {})).status, 503);
      assert.equal((await other.call("portal", {})).status, 503);
      await db
        .prepare("UPDATE session SET createdAt=? WHERE userId=?")
        .bind(Date.now() - 700000, admin.id)
        .run();
      assert.equal((await admin.call("admin")).status, 403);
      await other.call("tickets", {
        text: "Please delete this.",
        category: "Account access",
      });
      assert.equal(
        (await other.call("delete", {}, { "X-Confirm": "DELETE" })).status,
        200,
      );
      assert.equal(
        (
          await db
            .prepare("SELECT count(*) n FROM tickets WHERE owner=?")
            .bind(other.id)
            .first()
        ).n,
        0,
      );
      assert.equal((await other.call("library")).status, 401);
    },
  );
});
