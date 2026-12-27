import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";

const origin = process.env.NEXT_PUBLIC_CLOUD_ORIGIN;
assert(
  origin && new URL(origin).origin === origin && origin.startsWith("https:"),
);
async function check(path, expected, kind) {
  const response = await fetch(origin + path, {
    redirect: "manual",
    signal: AbortSignal.timeout(12000),
    headers: { "X-AlbumDays": "1" },
  });
  assert.equal(response.status, expected, "Unexpected status for " + path);
  assert(
    response.headers.get("content-type")?.includes(kind),
    "Wrong content type for " + path,
  );
  if (path.startsWith("/api/")) {
    assert(response.headers.get("cache-control")?.includes("no-store"));
    assert.equal(response.headers.get("referrer-policy"), "no-referrer");
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
    assert.equal(
      response.headers.get("cross-origin-resource-policy"),
      "same-origin",
    );
    assert(response.headers.get("x-robots-tag")?.includes("noindex"));
  }
  if (path === "/api/support/availability")
    assert.deepEqual(await response.json(), { staffed: false });
  else if (path.startsWith("/api/health"))
    assert.deepEqual(await response.json(), { ok: true });
  else if (kind === "text/html")
    assert((await response.text()).includes("AlbumDays"));
  else await response.body?.cancel();
}
for (let attempt = 0; ; attempt++) {
  try {
    await Promise.all([
      check("/OneAlbum/", 200, "text/html"),
      check("/api/health", 200, "application/json"),
      check("/OneAlbum/privacy/", 200, "text/html"),
      check("/OneAlbum/support/", 200, "text/html"),
      ...(process.env.ALBUMDAYS_CHECK_LOCKS === "1"
        ? [
            check("/api/health/pilot", 200, "application/json"),
            check("/api/support/availability", 200, "application/json"),
          ]
        : []),
      check("/api/me/library", 401, "application/json"),
      check("/api/me/admin", 401, "application/json"),
      check("/api/me/billing", 401, "application/json"),
    ]);
    if (process.env.ALBUMDAYS_CHECK_LOCKS === "1")
      console.log("Confirmed both pilot locks and unstaffed support.");
    console.log(
      "AlbumDays site, signed-out access and scheduled maintenance checks passed.",
    );
    break;
  } catch (e) {
    if (attempt >= 2) throw e;
    await wait(10000);
  }
}
