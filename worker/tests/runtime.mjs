import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { readFile, mkdir, readdir } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import { getWorkerAssetsDir } from "@cloudflare/build-output-utils";
import { bundle } from "../../scripts/cloud-build.mjs";
export async function runtime({
  outboundService,
  bindings = {},
  port = 0,
  assets = false,
  storage,
} = {}) {
  await mkdir(".cloudflare/test", { recursive: true });
  const scriptPath = ".cloudflare/test/worker.mjs";
  await bundle(scriptPath);
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      cf: false,
      ...(outboundService ? { outboundService } : {}),
      modules: true,
      scriptPath,
      port,
      host: "127.0.0.1",
      compatibilityDate: "2026-12-17",
      compatibilityFlags: ["nodejs_compat"],
      bindings: {
        ORIGIN: "http://localhost:8787",
        BETTER_AUTH_SECRET: randomBytes(42).toString("hex"),
        ...bindings,
      },
      ratelimits: {
        PUBLIC_GUARD: {
          namespace_id: "491805",
          simple: { limit: 180, period: 60 },
        },
      },
      d1Databases: ["DB"],
      r2Buckets: ["PREVIEWS"],
      ...(storage
        ? { d1Persist: storage + "/d1", r2Persist: storage + "/r2" }
        : {}),
      ...(assets
        ? {
            assets: {
              directory: getWorkerAssetsDir(process.cwd()),
              routerConfig: {
                has_user_worker: true,
                static_routing: {
                  user_worker: ["/api/*", "/"],
                  asset_worker: [],
                },
              },
            },
          }
        : {}),
    }),
  );
  const db = await mf.getD1Database("DB");
  const exists = await db
    .prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='user'")
    .first();
  if (!exists) {
    for (const file of (await readdir("migrations"))
      .filter((v) => v.endsWith(".sql"))
      .sort()) {
      const sql = await readFile("migrations/" + file, "utf8");
      const items = sql
        .replace(/^--.*$/gm, "")
        .trim()
        .split(
          /;\s*(?=ALTER TABLE|CREATE (?:TABLE|TRIGGER|(?:UNIQUE )?INDEX|VIEW)|DROP TRIGGER|INSERT INTO (?:capacity|controls|maintenance)|$)/g,
        )
        .map((x) => x.trim())
        .filter(Boolean);
      await db.batch(items.map((q) => db.prepare(q)));
    }
  }
  return { mf, db };
}
