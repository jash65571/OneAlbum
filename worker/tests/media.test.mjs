import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { runtime } from "./runtime.mjs";
import { launch, device, enroll, request, origin } from "./support.mjs";
import { storageLab, testStorage } from "./object-store.mjs";
import sharp from "sharp";

const sha = (data) =>
  createHash("sha256").update(Buffer.from(data)).digest("hex");
const partSize = 8388608;
test("Verified media, backup, ranged reads, failure recovery and purge", async (t) => {
  const lab = storageLab();
  const { mf, db } = await runtime({
    port: 8787,
    bindings: { ...testStorage, STAFF_MODE: "enabled" },
    outboundService: lab.outboundService,
  });
  t.after(() => mf.dispose());
  const r2 = await mf.getR2Bucket("PREVIEWS");
  const browser = await launch();
  t.after(() => browser.close());
  const { page: p } = await device(browser),
    { page: g } = await device(browser);
  assert.equal(await enroll(p), 200);
  await g.goto(origin + "/api/test");
  const call = (path, data) => request(p, "me/" + path, data);
  const a = {
    id: randomUUID(),
    name: "Test event",
    type: "Trip",
    date: "2026-12-01",
  };
  assert.equal((await call("album", a)).status, 200);
  const tokens = (await call("invite", { id: a.id })).body;
  const prefix = "g/" + a.id + "/upload/";
  assert.equal(
    (await request(g, prefix + "enter", { token: tokens.upload })).status,
    200,
  );
  const preview = await sharp({
    create: { width: 160, height: 90, channels: 3, background: "#741201" },
  })
    .jpeg()
    .toBuffer();
  const bytes = Buffer.concat([preview, Buffer.alloc(partSize, 37)]);
  const parts = [bytes.subarray(0, partSize), bytes.subarray(partSize)];
  const secret = randomUUID();
  const draft = {
    album: a.id,
    name: "test.jpg",
    type: "image/jpeg",
    by: "Guest",
    size: bytes.length,
    secret,
    digest: sha(parts.map(sha).join("")),
    previewSize: preview.length * 2,
    info: {
      width: 160,
      height: 90,
      camera: "Camera",
      fingerprint: "1234567890abcdefaabbcc",
    },
  };
  assert.equal((await call("review", { id: a.id, enabled: true })).status, 200);
  const start = () => request(g, prefix + "uploads", draft);
  const receipt = await start();
  assert.equal(receipt.status, 200);
  const id = receipt.body.id,
    path = "files/" + id + "/";
  const send = async (part, data, headers = {}) =>
    (
      await g.request.put(
        origin + "/api/" + prefix + "uploads/" + id + "/" + part,
        {
          data,
          headers: {
            "content-type": "application/octet-stream",
            "X-AlbumDays": "1",
            "X-Upload-Key": secret,
            origin,
            ...headers,
          },
        },
      )
    ).status();
  const put = (n) =>
    send("part/" + n, parts[n], { "X-Part-Hash": sha(parts[n]) });
  const finish = (thumb = preview, large = preview) =>
    send("finish", Buffer.concat([thumb, large]), {
      "X-Thumb-Length": String(thumb.length),
    });
  const get = (suffix = "", user = p, role = "me/") =>
    user.request.get(origin + "/api/" + role + path + "original", {
      headers: suffix ? { Range: suffix } : {},
    });
  const cron = async () => {
    const worker = await mf.getWorker();
    await worker.scheduled({ cron: "*/10 * * * *" });
  };
  await t.test(
    "Lost part retry, resume and failed completion cannot publish a partial file",
    async () => {
      lab.faults.write = 1;
      assert.equal(await put(0), 503);
      assert.equal((await start()).body.next, 0);
      assert.equal(await put(0), 200);
      assert.equal(await put(0), 200);
      const changed = Buffer.from(parts[0]);
      changed[changed.length - 1] ^= 1;
      assert.equal(
        await send("part/0", changed, { "X-Part-Hash": sha(parts[0]) }),
        400,
      );
      assert.equal(
        await send("part/0", changed, { "X-Part-Hash": sha(changed) }),
        409,
      );
      assert.equal(lab.stats.puts, 1);
      assert.equal((await start()).body.next, 1);
      assert.equal(await finish(), 400);
      assert.equal(await put(1), 200);
      const tiny = Buffer.from([255, 216, 255, 217]);
      const big = await sharp(preview)
        .resize(641, 2, { fit: "fill" })
        .jpeg()
        .toBuffer();
      for (const invalid of [
        tiny,
        big,
        preview.subarray(0, preview.length - 1),
        Buffer.concat([preview, tiny]),
      ]) {
        assert.equal(await finish(invalid), 415);
        assert.equal((await get()).status(), 404);
      }
      lab.faults.read = 1;
      assert.equal(await finish(), 503);
      assert.equal((await get()).status(), 404);
      const labelled = await sharp(preview)
        .withMetadata()
        .withExifMerge({ IFD0: { Artist: "Private test name" } })
        .jpeg({ progressive: true })
        .toBuffer();
      assert((await sharp(labelled).metadata()).exif);
      assert.equal(await finish(labelled, labelled), 200);
      const clean = Buffer.from(
        await (await r2.get(id + "/preview")).arrayBuffer(),
      );
      assert.equal((await sharp(clean).metadata()).exif, undefined);
      assert.deepEqual(
        await sharp(labelled).raw().toBuffer(),
        await sharp(clean).raw().toBuffer(),
      );
      assert.equal(await finish(), 200);
      assert.equal(sha(lab.objects.get(id)), sha(bytes));
      assert.equal(
        sha(await (await r2.get(id + "/original")).arrayBuffer()),
        sha(bytes),
      );
      assert.equal(lab.partial.size, 0);
    },
  );
  await t.test(
    "Review holds originals, previews and covers across links until explicit owner approval",
    async () => {
      const view = "g/" + a.id + "/view/";
      const limited = "g/" + a.id + "/preview/";
      assert.equal((await call("invite", { id: a.id, days: 100 })).status, 400);
      const ticket = (await call("invite", { id: a.id, days: 1 })).body;
      assert(Math.abs(ticket.expires - Date.now() - 86400000) < 30000);
      assert.equal(
        (await request(g, view + "enter", { token: ticket.preview })).status,
        403,
      );
      assert.equal(
        (await request(g, limited + "enter", { token: ticket.preview })).status,
        200,
      );
      assert.equal(
        (await request(g, limited + "library")).body.media.length,
        0,
      );
      assert.equal(
        (await request(g, view + "enter", { token: tokens.view })).status,
        200,
      );
      assert.equal((await call("library")).body.media[0].held, true);
      assert.equal(
        (await call("review", { id: a.id, enabled: false })).status,
        200,
      );
      const album = (await call("library")).body.albums[0];
      assert.equal((await call("album", { ...album, cover: id })).status, 200);
      const hidden = (await request(g, view + "library")).body;
      assert.equal(hidden.media.length, 0);
      assert.equal(hidden.albums[0].cover, undefined);
      for (const scope of [view, prefix]) {
        for (const size of ["thumb", "preview", "original", "playback"])
          assert.equal(
            (
              await g.request.get(origin + "/api/" + scope + path + size)
            ).status(),
            404,
          );
      }
      assert.equal(
        (await request(g, "me/approve", { id: a.id, ids: [id] })).status,
        401,
      );
      assert.equal(
        (await call("approve", { id: a.id, ids: [id, randomUUID()] })).status,
        409,
      );
      assert.equal(
        (await request(g, view + "library?since=" + hidden.revision)).body
          .unchanged,
        true,
      );
      assert.equal(
        (await call("approve", { id: a.id, ids: [id] })).status,
        200,
      );
      assert.equal(
        (await call("approve", { id: a.id, ids: [id] })).status,
        409,
      );
      const shown = (
        await request(g, view + "library?since=" + hidden.revision)
      ).body;
      assert.equal(shown.media[0].id, id);
      assert.equal(shown.albums[0].cover, id);
      assert.equal((await get("", g, view)).status(), 200);
      const redacted = (await request(g, limited + "library")).body.media[0];
      assert.equal(redacted.id, id);
      assert.equal(redacted.previewOnly, true);
      assert.notEqual(redacted.name, draft.name);
      assert.notEqual(redacted.by, draft.by);
      assert.equal(redacted.size, 0);
      for (const key of ["digest", "note", "info", "mirrored", "playable"])
        assert.equal(redacted[key], undefined);
      for (const size of ["thumb", "preview", "original", "playback"]) {
        const r = await g.request.get(origin + "/api/" + limited + path + size);
        assert.equal(
          r.status(),
          ["thumb", "preview"].includes(size) ? 200 : 404,
        );
        if (r.ok())
          assert.equal(
            (await sharp(await r.body()).metadata()).exif,
            undefined,
          );
      }
      assert.equal((await request(g, limited + "uploads", draft)).status, 403);
      const report = await request(g, view + "report", {
        category: "Report abuse",
        text: "Review this original.",
        media: id,
      });
      assert.equal(report.status, 200);
      const reviewPage = (await device(browser)).page;
      assert.equal(await enroll(reviewPage), 200);
      const actor = (await request(reviewPage, "me/library")).body.profile.id;
      await db
        .prepare("INSERT INTO staff VALUES(?,'safety',0)")
        .bind(actor)
        .run();
      const action = (action) =>
        request(reviewPage, "me/admin/change", {
          action,
          id,
          reason: "Reported content review",
        });
      assert.equal((await action("quarantine")).status, 200);
      assert.equal((await get("", g, view)).status(), 404);
      assert.equal((await get()).status(), 200);
      assert.equal((await request(g, view + "library")).body.media.length, 0);
      assert.equal(
        (await request(g, prefix + "library")).body.albums[0].cover,
        undefined,
      );
      assert.equal((await action("clear-hold")).status, 200);
      assert.equal((await get("", g, view)).status(), 200);
      shown.revision = (await request(g, view + "library")).body.revision;
      assert.equal(
        (await call("preferences", { name: "Only the owner sees this" }))
          .status,
        200,
      );
      assert.equal(
        (await request(g, view + "library?since=" + shown.revision)).body
          .unchanged,
        true,
      );
    },
  );
  await t.test(
    "Full, open, closed, suffix and invalid ranges with private metadata",
    async () => {
      const media = (await call("library")).body.media[0];
      assert.equal(media.mirrored, true);
      assert.equal(media.info.camera, "Camera");
      const profile = (await call("library")).body.profile;
      const delta = async (p) =>
        (await call("library?delta=1&since=" + p.id + "." + p.revision)).body;
      assert.equal(
        (await call("details", { id, note: "Private tag", edits: media.edits }))
          .status,
        200,
      );
      const update = await delta(profile);
      assert.equal(update.delta, true);
      assert.equal(update.media[0].note, "Private tag");
      assert.equal((await delta(update.profile)).unchanged, true);
      assert.equal(
        (await call("details", { id, note: "Stale", edits: 0 })).status,
        409,
      );
      assert.equal((await get("", g, prefix)).status(), 404);
      const view = "g/" + a.id + "/view/";
      assert.equal(
        (await request(g, view + "enter", { token: tokens.view })).status,
        200,
      );
      const visible = (await request(g, view + "library")).body.media[0];
      for (const field of ["note", "digest", "info", "secret", "mirrored"])
        assert.equal(visible[field], undefined);
      const full = await get("", g, view);
      assert.equal(sha(await full.body()), sha(bytes));
      for (const [spec, start, end] of [
        ["bytes=8-100", 8, 101],
        ["bytes=" + partSize + "-", partSize, bytes.length],
        ["bytes=-12", bytes.length - 12, bytes.length],
      ]) {
        const res = await get(spec);
        assert.equal(res.status(), 206);
        assert.equal(
          res.headers()["content-range"],
          "bytes " + start + "-" + (end - 1) + "/" + bytes.length,
        );
        assert.deepEqual(await res.body(), bytes.subarray(start, end));
      }
      assert.equal((await get("bytes=999999999-")).status(), 416);
      assert.equal((await get("bytes=0-1,2-3")).status(), 400);
    },
  );
  await t.test(
    "Missing R2 copy falls back to a pinned version then cron restores the backup",
    async () => {
      await r2.delete(id + "/original");
      const r = await get("bytes=0-79");
      assert.equal(r.status(), 206);
      assert.deepEqual(await r.body(), bytes.subarray(0, 80));
      assert.equal((await call("library")).body.media[0].mirrored, false);
      await cron();
      assert.equal((await call("library")).body.media[0].mirrored, true);
      assert.equal(
        sha(await (await r2.get(id + "/original")).arrayBuffer()),
        sha(bytes),
      );
    },
  );
  await t.test(
    "After primary loss, scheduled audit rebuilds a multipart B2 original from R2",
    async () => {
      lab.objects.delete(id);
      await db.prepare("UPDATE media SET mirrorAfter=0").run();
      assert.equal(sha(await (await get()).body()), sha(bytes));
      await cron();
      assert.equal(sha(lab.objects.get(id)), sha(bytes));
      assert.equal((await call("library")).body.media[0].mirrored, true);
      assert.equal(lab.partial.size, 0);
    },
  );
  await t.test(
    "Lost preview is identified and a scoped owner can rebuild it without changing original bytes",
    async () => {
      await r2.delete(id + "/thumb");
      await db.prepare("UPDATE media SET mirrorAfter=0").run();
      await cron();
      assert.equal((await call("library")).body.media[0].failed, true);
      const repair = (who, where) =>
        who.request.put(origin + "/api/" + where + path + "repair", {
          data: Buffer.concat([preview, preview]),
          headers: {
            origin,
            "content-type": "application/octet-stream",
            "X-AlbumDays": "1",
            "X-Thumb-Length": String(preview.length),
            "X-Media-Info": encodeURIComponent(JSON.stringify(draft.info)),
          },
        });
      assert.equal((await repair(g, prefix)).status(), 403);
      assert.equal((await repair(p, "me/")).status(), 200);
      assert.equal((await repair(p, "me/")).status(), 409);
      assert.equal((await call("library")).body.media[0].failed, false);
      assert.equal(
        sha(await (await r2.get(id + "/thumb")).arrayBuffer()),
        sha(preview),
      );
      assert.equal((await get()).headers()["x-albumdays-digest"], draft.digest);
    },
  );
  await t.test(
    "Storage budget and filename policy reject unsafe reservations",
    async () => {
      const candidate = {
        ...draft,
        digest: sha("budget"),
        secret: randomUUID(),
      };
      assert.equal(
        (await call("uploads", { ...candidate, name: "scan.svg" })).status,
        400,
      );
      await db
        .prepare("UPDATE capacity SET originals=7800000000,previews=1200000000")
        .run();
      assert.equal((await call("uploads", candidate)).status, 409);
      await db
        .prepare("UPDATE capacity SET originals=?,previews=?")
        .bind(bytes.length, draft.previewSize)
        .run();
    },
  );
  await t.test(
    "Health check fails closed for stale cleanup or sustained storage pressure and recovers",
    async () => {
      const probe = () =>
        p.request.get(origin + "/api/health", {
          headers: { "X-AlbumDays": "1" },
        });
      await cron();
      assert.deepEqual(await (await probe()).json(), { ok: true });
      await db.prepare("UPDATE maintenance SET completed=1").run();
      assert.equal((await probe()).status(), 503);
      await db.prepare("UPDATE capacity SET originals=7300000000").run();
      for (let i = 0; i < 3; i++) await cron();
      const response = await probe();
      assert.equal(response.status(), 503);
      assert.deepEqual(await response.json(), { ok: false });
      await db
        .prepare("UPDATE capacity SET originals=?")
        .bind(bytes.length)
        .run();
      await cron();
      assert.equal((await probe()).status(), 200);
      // Object retries can be much farther apart than the scheduler interval.
      for (let i = 0; i < 3; i++) {
        lab.faults.read = 1;
        await db.prepare("UPDATE media SET mirrorAfter=0").run();
        await cron();
        if (i < 2) await cron();
      }
      assert.equal((await probe()).status(), 503);
      await db.prepare("UPDATE media SET mirrorAfter=0").run();
      await cron();
      assert.equal((await probe()).status(), 200);
    },
  );
  await t.test(
    "Purge blocks reads immediately and holds quota until cleanup succeeds",
    async () => {
      const trash = await call("files", {
        action: "trash",
        books: [],
        files: [{ id }],
      });
      assert.equal(trash.status, 200);
      lab.faults.delete = 1;
      assert.equal(
        (
          await call("files", {
            action: "purge",
            books: [],
            files: [{ id, trashedAt: trash.body.when }],
          })
        ).status,
        200,
      );
      assert.equal((await get()).status(), 404);
      for (let n = 0; n < 50 && lab.faults.delete; n++)
        await new Promise((r) => setTimeout(r, 50));
      assert.equal(lab.faults.delete, 0);
      assert.equal(
        (await db.prepare("SELECT originals FROM capacity").first()).originals,
        bytes.length,
      );
      await db
        .prepare("UPDATE media SET lease=0,expiry=0 WHERE state='purge'")
        .run();
      await cron();
      assert.deepEqual(
        await db.prepare("SELECT originals,previews FROM capacity").first(),
        { originals: 0, previews: 0 },
      );
      assert.equal((await r2.list()).objects.length, 0);
      assert.equal(lab.objects.size, 0);
    },
  );
});
