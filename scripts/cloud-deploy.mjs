import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { getWorkerConfigPath } from "@cloudflare/build-output-utils";
import { resolve } from "node:path";
import assert from "node:assert/strict";
const cfg = JSON.parse(
  readFileSync(getWorkerConfigPath(process.cwd()), "utf8"),
);
const {
  NEXT_PUBLIC_CLOUD_ORIGIN: origin,
  ALBUMDAYS_D1_ID: id,
  ALBUMDAYS_SECRETS_FILE: secrets,
} = process.env;
assert(
  origin &&
    new URL(origin).protocol === "https:" &&
    cfg.env.ORIGIN.value === origin,
  "Confirm the production origin",
);
assert(
  id &&
    cfg.env.DB.id === id &&
    cfg.name === "albumdays" &&
    cfg.env.DB.name === "albumdays",
  "Confirm the AlbumDays resources",
);
assert.equal(
  cfg.env.PREVIOUS_ORIGIN.value,
  process.env.ALBUMDAYS_PREVIOUS_ORIGIN || origin,
);
assert.equal(
  cfg.env.PREVIEWS.name,
  process.env.ALBUMDAYS_PREVIEWS || "albumdays-previews",
);
assert.equal(
  cfg.domains?.[0]?.hostname || cfg.domains?.[0],
  process.env.ALBUMDAYS_CUSTOM_HOST,
);
const cf = (...args) => {
  const r = spawnSync(
    process.execPath,
    [resolve("node_modules/cf/bin/cf"), ...args],
    { stdio: "inherit" },
  );
  if (r.status !== 0) throw Error("Cloudflare step failed: " + args[0]);
};
assert.equal(
  cfg.env.BILLING_MODE.value,
  process.env.ALBUMDAYS_BILLING || "off",
);
assert.equal(
  cfg.env.STAFF_MODE.value,
  process.env.ALBUMDAYS_STAFF_APPROVED === origin ? "enabled" : "locked",
  "Confirm the staff lock",
);
if (cfg.env.BILLING_MODE.value === "off")
  assert(!cfg.env.STRIPE_CONFIG, "Stripe must be unbound while locked");
if (cfg.env.BILLING_MODE.value === "live")
  assert.equal(process.env.ALBUMDAYS_SALES_APPROVED, origin);
if (cfg.env.BILLING_MODE.value !== "off") {
  const r = spawnSync(process.execPath, ["scripts/stripe-check.mjs"], {
    stdio: "inherit",
  });
  if (r.status !== 0) throw Error("Stripe preflight failed. Release stopped.");
}
let args = [];
if (secrets) {
  const entries = JSON.parse(readFileSync(secrets, "utf8"));
  assert.deepEqual(Object.keys(entries).sort(), [
    "B2_APPLICATION_KEY",
    "B2_BUCKET",
    "B2_KEY_ID",
    "B2_REGION",
    "BETTER_AUTH_SECRET",
    ...(cfg.env.BILLING_MODE.value === "off" ? [] : ["STRIPE_CONFIG"]),
  ]);
  assert(
    Object.values(entries).every(
      (v) => typeof v === "string" && v.length > 0,
    ) && entries.BETTER_AUTH_SECRET.length >= 32,
  );
  args = ["--secrets-file", resolve(secrets)];
}
cf("deploy", "--prebuilt", "--dry-run", "--no-provision");
cf("d1", "migrations", "apply", id, "--dir", "migrations");
cf("deploy", "--prebuilt", "--no-provision", ...args);
// Retry propagation delays. Probe the public HTML, assets, and unauthenticated boundary.
for (const base of new Set([origin, cfg.env.PREVIOUS_ORIGIN.value])) {
  for (let attempt = 0; ; attempt++) {
    try {
      const get = (path) =>
        fetch(base + path, {
          redirect: "manual",
          signal: AbortSignal.timeout(15000),
          headers: { "X-AlbumDays": "1" },
        });
      const [home, api, icon] = await Promise.all([
        get("/OneAlbum/"),
        get("/api/me/library"),
        get("/OneAlbum/tab-icons/dark.png"),
      ]);
      assert(
        home.ok &&
          (await home.text()).includes('href="' + origin + '/OneAlbum/"'),
      );
      assert.equal(api.status, 401);
      assert(
        icon.ok && icon.headers.get("content-type")?.includes("image/png"),
      );
      if (
        cfg.env.BILLING_MODE.value === "off" &&
        cfg.env.STAFF_MODE.value === "locked"
      ) {
        const res = await get("/api/health/pilot");
        assert.equal(res.status, 200, "Check the pilot locks");
        assert.deepEqual(await res.json(), { ok: true });
        console.log("Verified the payment and staff locks.");
      }
      console.log("Verified homepage, icon and private API at " + base);
      break;
    } catch (e) {
      if (attempt >= 4) throw e;
      await new Promise((resolve) => setTimeout(resolve, 4000));
    }
  }
}
