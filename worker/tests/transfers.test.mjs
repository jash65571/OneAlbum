import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { runtime } from "./runtime.mjs";
import { launch, device, enroll, request, origin } from "./support.mjs";
const digest = (data) => createHash("sha256").update(data).digest("hex");
const album = () => ({
  id: randomUUID(),
  name: "At the lake",
  date: "2026-05-23",
  type: "Family",
});
const file = (id, size = 20) => ({
  album: id,
  size,
  by: "Alex",
  type: "image/jpeg",
  name: "Lake.jpg",
  previewSize: 52,
  secret: randomUUID(),
  digest: digest(randomUUID()),
});
test("Reservations, authorization and recovery in an isolated DB", async (t) => {
  const { mf, db } = await runtime({
    port: 8787,
    bindings: { PREVIOUS_ORIGIN: "https://old.example.org" },
  });
  t.after(() => mf.dispose());
  const b = await launch();
  t.after(() => b.close());
  const p = (await device(b)).page,
    visitor = (await device(b)).page;
  assert.equal(await enroll(p), 200);
  await visitor.goto(origin + "/api/test");
  const call = (path, data) => request(p, "me/" + path, data);
  const a = album(),
    other = album();
  for (const item of [a, other])
    assert.equal((await call("album", item)).status, 200);
  await t.test(
    "Cross-site requests, wrong origins and unsafe auth methods are denied",
    async () => {
      const headers = {
        "X-AlbumDays": "1",
        "Content-Type": "application/json",
      };
      for (const url of ["https://old.example.org", "http://localhost:8787"]) {
        assert.equal(
          (await mf.dispatchFetch(url + "/api/me/library", { headers })).status,
          401,
        );
        assert.equal(
          (
            await mf.dispatchFetch(url + "/api/me/preferences", {
              headers: { ...headers, Origin: "https://third.example.org" },
              method: "POST",
              body: "{}",
            })
          ).status,
          403,
        );
      }
      assert.equal(
        (
          await mf.dispatchFetch("https://wrong.example.org/api/me/library", {
            headers,
          })
        ).status,
        503,
      );
      assert.equal((await request(p, "auth/delete-user", {})).status, 404);
      assert.equal((await request(p, "me/delete", {})).status, 400);
    },
  );
  const tokens = (await call("invite", { id: a.id })).body;
  const guest = (mode, route, data) =>
    request(visitor, "g/" + a.id + "/" + mode + "/" + route, data);
  await t.test(
    "Guests are scoped to one album and role, including before upload",
    async () => {
      for (const role of ["view", "upload"])
        assert.equal(
          (await guest(role, "enter", { token: tokens[role] })).status,
          200,
        );
      assert.equal((await guest("view", "uploads", file(a.id))).status, 403);
      assert.equal(
        (await guest("upload", "uploads", file(other.id))).status,
        403,
      );
      assert.equal(
        (await guest("upload", "cancel", { id: randomUUID() })).status,
        403,
      );
      const legacy = {
        id: randomUUID(),
        date: 1,
        by: "Owner",
        source: "library",
        favorite: true,
      };
      assert.equal(
        (await guest("upload", "uploads", { ...file(a.id), legacy })).status,
        403,
      );
      assert.equal(
        (await call("guest-access", { id: a.id, enabled: false })).status,
        200,
      );
      assert.equal((await guest("upload", "uploads", file(a.id))).status, 403);
      assert.equal(
        (await call("guest-access", { id: a.id, enabled: true })).status,
        200,
      );
    },
  );
  const body = Buffer.from("invalid photo"),
    draft = file(a.id, body.length);
  const created = await call("uploads", draft);
  assert.equal(created.status, 200);
  const id = created.body.id;
  await t.test(
    "Duplicate submission resumes the same reservation, without exposing it to guests",
    async () => {
      const receipt = await call("uploads", draft);
      assert.equal(receipt.body.next, 0);
      assert.equal(receipt.body.id, id);
      const { profile } = (await call("library")).body;
      assert.equal(profile.reserved, body.length);
      assert.equal(profile.pending.length, 1);
      assert.equal(profile.pending[0].id, id);
      assert.equal(profile.pending[0].secret, undefined);
      assert.equal((await guest("upload", "library")).body.media.length, 0);
      assert.equal((await guest("view", "library")).body.media.length, 0);
      assert.equal((await call("files/" + id + "/original")).status, 404);
      assert.equal(
        (await request(p, "me/delete", {}, { "X-Confirm": "DELETE" })).status,
        409,
      );
    },
  );
  await t.test(
    "MIME, length, digest, part order, lease and upload keys fail closed before B2",
    async () => {
      const part = async (key, data, hash, index = 0) =>
        p.request.put(origin + "/api/me/uploads/" + id + "/part/" + index, {
          data,
          headers: {
            origin,
            "X-AlbumDays": "1",
            "X-Upload-Key": key,
            "X-Part-Hash": hash,
            "Content-Type": "application/octet-stream",
          },
        });
      const h = digest(body);
      assert.equal((await part(randomUUID(), body, h)).status(), 403);
      assert.equal((await part(draft.secret, body, h, 1)).status(), 400);
      assert.equal(
        (await part(draft.secret, body.subarray(1), h)).status(),
        400,
      );
      assert.equal(
        (await part(draft.secret, body, digest("wrong"))).status(),
        400,
      );
      assert.equal((await part(draft.secret, body, h)).status(), 415);
      const m = await db
        .prepare("SELECT state,lease FROM media WHERE id=?")
        .bind(id)
        .first();
      assert.equal(m.state, "pending");
      assert.equal(m.lease, 0);
    },
  );
  await t.test(
    "Concurrent reservations cannot exceed album, user or service limits",
    async () => {
      const statuses = (
        await Promise.all(
          [1, 2].map(() => call("uploads", file(a.id, 600000000))),
        )
      )
        .map((v) => v.status)
        .sort();
      assert.deepEqual(statuses, [200, 409]);
      assert.equal(
        (await call("uploads", file(other.id, 1000000000))).status,
        200,
      );
      const c = album();
      assert.equal((await call("album", c)).status, 200);
      assert.equal((await call("uploads", file(c.id, 400000000))).status, 409);
      const original = 1600000000 + body.length;
      assert.equal((await call("library")).body.profile.reserved, original);
      await db
        .prepare("UPDATE capacity SET originals=8000000000 WHERE id=1")
        .run();
      assert.equal((await call("uploads", file(c.id))).status, 409);
      await db
        .prepare("UPDATE capacity SET originals=? WHERE id=1")
        .bind(original)
        .run();
      assert.equal(
        (await db.prepare("SELECT count(*) n FROM media").first()).n,
        3,
      );
    },
  );
  await t.test(
    "Atomic batch and optimistic version checks leave data untouched on conflict",
    async () => {
      assert.equal(
        (
          await call("files", {
            action: "trash",
            books: [{ id: a.id }, { id: randomUUID() }],
            files: [],
          })
        ).status,
        409,
      );
      assert.equal(
        (await call("library")).body.albums.find((x) => x.id === a.id)
          .trashedAt,
        undefined,
      );
      assert.equal(
        (await call("album", { ...a, version: 1, cover: id })).status,
        409,
      );
      assert.equal((await call("album", { ...a, version: 1 })).status, 200);
      assert.equal((await call("album", { ...a, version: 1 })).status, 409);
    },
  );
});
