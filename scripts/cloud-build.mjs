import { build } from "esbuild";
import { indexKey } from "../growth/config.mjs";
import { mkdir, cp, writeFile, readFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { spawnSync } from "node:child_process";
import { loadAndParseConfig } from "@cloudflare/config";
import {
  writeRootConfig,
  writeWorkerConfig,
  getWorkerBundleDir,
  cleanBuildOutputDir,
  getWorkerAssetsDir,
} from "@cloudflare/build-output-utils";
const root = process.cwd();
export async function bundle(dest) {
  await build({
    entryPoints: ["worker/index.ts"],
    outfile: dest,
    bundle: true,
    platform: "neutral",
    mainFields: ["module", "main"],
    conditions: ["workerd", "worker", "browser", "import"],
    format: "esm",
    target: "es2022",
    external: ["node:*", "cloudflare:*"],
    minify: true,
    legalComments: "none",
    define: { "process.env.NODE_ENV": '"production"' },
  });
}
if (process.argv[1] === resolve("scripts/cloud-build.mjs")) {
  const origin =
    process.env.NEXT_PUBLIC_CLOUD_ORIGIN || "http://localhost:8787";
  if (
    new URL(origin).origin !== origin ||
    (!origin.startsWith("https://") && origin !== "http://localhost:8787")
  )
    throw Error("Set the exact HTTPS origin without a trailing slash");
  process.env.NEXT_PUBLIC_CLOUD_ORIGIN = origin;
  process.env.NEXT_PUBLIC_SELLING = process.env.ALBUMDAYS_BILLING || "off";
  const context = { mode: "production", isPreview: false };
  const { config } = await loadAndParseConfig(
    resolve("cloudflare.config.ts"),
    context,
  );
  if (!process.argv.includes("--reuse-site")) {
    const child = spawnSync(
      process.execPath,
      [process.env.npm_execpath, "run", "build"],
      { stdio: "inherit" },
    );
    if (child.status !== 0) process.exit(1);
  }
  const home = await readFile("out/index.html", "utf8");
  if (!home.includes('href="' + origin + '/OneAlbum/"'))
    throw Error("Build the cloud frontend for the selected origin first");
  await cleanBuildOutputDir(root);
  const assets = getWorkerAssetsDir(root),
    output = getWorkerBundleDir(root);
  await mkdir(output, { recursive: true });
  await bundle(join(output, "worker.mjs"));
  await cp("out", join(assets, "OneAlbum"), { recursive: true });
  await cp("out/404.html", join(assets, "404.html"));
  await cp("out/robots.txt", join(assets, "robots.txt"));
  await cp("out/sitemap.xml", join(assets, "sitemap.xml"));
  await writeFile(join(assets, "OneAlbum", indexKey + ".txt"), indexKey);
  await writeFile(
    join(assets, "_headers"),
    `/*
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Referrer-Policy: no-referrer
  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()
  Content-Security-Policy: default-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'; img-src 'self' blob: data:; media-src 'self' blob:; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; worker-src 'self' blob:; connect-src 'self' blob:
/OneAlbum/guest/*
  X-Robots-Tag: noindex, nofollow
/OneAlbum/library/*
  X-Robots-Tag: noindex, nofollow
/OneAlbum/admin/*
  X-Robots-Tag: noindex, nofollow
/OneAlbum/_next/static/*
  Cache-Control: public, max-age=31536000, immutable
`,
  );
  const { entrypoint, ...worker } = config.worker;
  await writeRootConfig({ root, buildContext: context });
  await writeWorkerConfig({
    root,
    config: worker,
    manifest: {
      type: "complete",
      mainModule: "worker.mjs",
      modules: { "worker.mjs": { type: "esm" } },
    },
  });
  console.log("Packaged AlbumDays and its Worker for " + origin);
}
