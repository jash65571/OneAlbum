import { test } from "node:test";
import assert from "node:assert/strict";
import { runtime } from "./runtime.mjs";
import { launch, device } from "./support.mjs";
import { randomUUID } from "node:crypto";

// Reserved test hosts are rendered by Chromium. The Worker, Better Auth, WebAuthn
// challenges, D1 database and cookie responses are real, entirely local.
test("A domain switch preserves the library and guest invitations with isolated sessions", async (t) => {
  const previous = "https://archive.example.org",
    primary = "https://albums.example.net";
  const { mf } = await runtime({
    bindings: { ORIGIN: primary, PREVIOUS_ORIGIN: previous },
  });
  t.after(() => mf.dispose());
  const b = await launch();
  t.after(() => b.close());
  async function client(base) {
    const { page } = await device(b);
    await page.route(base + "/", (r) =>
      r.fulfill({
        contentType: "text/html",
        body: "<!doctype html><title>AlbumDays</title>",
      }),
    );
    await page.goto(base + "/");
    const jar = new Map();
    const send = async (path, data, code) => {
      const headers = {
        Origin: base,
        "X-AlbumDays": "1",
        "Content-Type": "application/json",
        Cookie: [...jar.entries()].map(([k, v]) => k + "=" + v).join("; "),
      };
      if (code) headers["X-AlbumDays-Recovery"] = code;
      const r = await mf.dispatchFetch(base + "/api/" + path, {
        method: data ? "POST" : "GET",
        headers,
        body: JSON.stringify(data),
      });
      for (const line of r.headers.getSetCookie()) {
        const part = line.split(";")[0];
        jar.set(
          part.slice(0, part.indexOf("=")),
          part.slice(part.indexOf("=") + 1),
        );
      }
      return { status: r.status, data: await r.json() };
    };
    const register = async (code) => {
      const { status, data } = await send(
        "auth/passkey/generate-register-options",
        undefined,
        code,
      );
      assert.equal(status, 200);
      assert.equal(data.rp.id, new URL(base).hostname);
      const response = await page.evaluate(async (data) => {
        const key = await navigator.credentials.create({
          publicKey: PublicKeyCredential.parseCreationOptionsFromJSON(data),
        });
        return key.toJSON();
      }, data);
      const result = await send(
        "auth/passkey/verify-registration",
        { response, createSession: true },
        code,
      );
      assert.equal(result.status, 200);
    };
    return { register, send };
  }
  const old = await client(previous);
  await old.register();
  const id = randomUUID();
  assert.equal(
    (
      await old.send("me/album", {
        id,
        name: "Before the move",
        date: "2026-10-01",
        type: "Family",
      })
    ).status,
    200,
  );
  const { data: link } = await old.send("me/invite", { id });
  const {
    data: { code },
  } = await old.send("me/recovery", {});
  const moved = await client(primary);
  assert.equal((await moved.send("me/library")).status, 401);
  await moved.register(code);
  assert.equal((await moved.send("me/library")).data.albums[0].id, id);
  assert.equal((await old.send("me/library")).status, 401);
  for (const guest of [old, await client(primary)]) {
    const path = "g/" + id + "/upload/";
    assert.equal(
      (await guest.send(path + "enter", { token: link.upload })).status,
      200,
    );
    assert.equal((await guest.send(path + "library")).data.albums[0].id, id);
  }
});
