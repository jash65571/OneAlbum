import {
  origin,
  root,
  paths,
  validate,
  request,
  plan,
  privateFile,
  hash,
  guides,
  indexKey,
} from "./config.mjs";
import assert from "node:assert/strict";
import fs from "node:fs";
import { due } from "./editions.mjs";
const live = process.argv.includes("--live");

const read = async (path) =>
  live
    ? (await request(root + path)).text()
    : fs.readFileSync(
        "out/" + (path.endsWith("/") || !path ? path + "index.html" : path),
        "utf8",
      );
validate();
const map = await read("sitemap.xml");
assert.deepEqual(
  [...map.matchAll(/<loc>(.*?)<\/loc>/g)].map((x) => x[1]).sort(),
  paths.slice().sort(),
);
const reels = plan.posts.filter((p) => p.format === "reel");
assert.equal(map.split("<video:video>").length - 1, reels.length);
for (const p of reels) {
  const n = String(p.day).padStart(2, "0");
  const mp4 = "field/notes/" + n + ".mp4",
    poster = "field/sizes/" + n + ".webp",
    track = "field/notes/" + n + ".vtt";
  assert(
    map.includes("<video:content_loc>" + root + mp4 + "</video:content_loc>") &&
      map.includes(
        "<video:thumbnail_loc>" + root + poster + "</video:thumbnail_loc>",
      ),
  );
  for (const [file, type] of [
    [mp4, "video/mp4"],
    [poster, "image/webp"],
    [track, "text/vtt"],
  ]) {
    if (!live) {
      assert(fs.statSync("out/" + file).size > 64);
      continue;
    }
    const r = await request(
      root + file,
      file === mp4 ? { headers: { Range: "bytes=0-15" } } : { method: "HEAD" },
    );
    assert(r.headers.get("content-type")?.includes(type), file + " MIME");
    if (file === mp4) {
      const fileBytes = fs.readFileSync("public/" + file);
      assert(fileBytes.length <= 768 * 1024);
      const actual = Buffer.from(await r.arrayBuffer());
      if (r.status === 206) assert.deepEqual(actual, fileBytes.subarray(0, 16));
      else {
        assert.equal(r.status, 200);
        assert.equal(hash(actual), hash(fileBytes), file + " content");
      }
    }
  }
}
const text = live
  ? await (await request(origin + "/robots.txt")).text()
  : await read("robots.txt");
assert(
  text.includes(root + "sitemap.xml") &&
    !/Disallow:\s*\/OneAlbum/.test(text) &&
    text.includes("/api/"),
);
const visited = new Set(),
  titles = new Set(),
  descriptions = new Set(),
  digests = {},
  codes = [];
let schema = 0,
  links = 0,
  maxBytes = 0;
for (const url of paths) {
  const route = url.slice(root.length);
  const html = await read(route),
    head = html.split("</head>")[0];
  assert.equal(head.match(/rel="canonical"/g)?.length, 1, url);
  assert(
    head.includes('rel="canonical" href="' + url + '"') &&
      !head.includes("noindex"),
    url,
  );
  const title = head.match(/<title>([^<]+)<\/title>/)?.[1],
    desc = head.match(/name="description" content="([^"]+)"/)?.[1];
  assert(
    title && desc && !titles.has(title) && !descriptions.has(desc),
    "Missing or repeated metadata at " + url,
  );
  titles.add(title);
  descriptions.add(desc);
  const card = head.match(/property="og:image" content="([^"]+)"/)?.[1];
  assert(
    card?.startsWith(root) &&
      head.includes('name="twitter:image" content="' + card + '"'),
  );
  if (!codes.includes(card)) {
    if (live)
      assert(
        (await request(card, { method: "HEAD" })).headers
          .get("content-type")
          ?.startsWith("image/"),
      );
    else assert(fs.statSync("out/" + card.slice(root.length)).size > 0);
    codes.push(card);
  }
  const sets = [
    ...html.matchAll(/<script type="application\/ld\+json">([^<]*)<\/script>/g),
  ];
  if (route.startsWith("guides/") || route === "") assert(sets.length > 0);
  for (const [, data] of sets) {
    const entry = JSON.parse(data);
    assert.equal(entry["@context"], "https://schema.org");
    if (route.startsWith("watch/")) {
      assert.equal(entry["@type"], "VideoObject");
      assert(
        entry.contentUrl.startsWith(root + "field/notes/") &&
          entry.thumbnailUrl.startsWith(root + "field/sizes/") &&
          entry.duration === "PT12S" &&
          entry.transcript.length > 35,
      );
      assert(
        html.includes("<video") &&
          html.includes('kind="captions"') &&
          html.includes(entry.contentUrl.slice(origin.length)),
      );
    }
    schema++;
  }
  const guide = guides.find((g) => "guides/" + g.slug + "/" === route);
  if (guide) {
    assert(html.includes('<html lang="' + guide.lang + '"'));
    if (guide.lang !== "en" || guide === guides[0])
      for (const lang of ["en", "es", "fr", "pt", "de", "x-default"])
        assert(
          head.toLowerCase().includes('hreflang="' + lang.toLowerCase() + '"'),
        );
  }
  for (const [, target] of html.matchAll(/<a\b[^>]*?\shref="([^"]+)"/g)) {
    if (!target.startsWith("/OneAlbum/")) continue;
    const dst = new URL(target, origin);
    if (
      !dst.pathname.endsWith("/") ||
      /^\/OneAlbum\/(?:guest|library|admin)\//.test(dst.pathname)
    )
      continue;
    assert(
      paths.includes(origin + dst.pathname),
      "Bad internal link on " + route + " to " + dst.pathname,
    );
    visited.add(dst.pathname);
    links++;
  }
  const body = html.split("<main")[1]?.split("</main>")[0] || html;
  digests[url] = hash(
    [
      title,
      desc,
      card,
      body.replace(/<[^>]*>/g, " ").replace(/\s+/g, " "),
    ].join("|"),
  );
  maxBytes = Math.max(maxBytes, Buffer.byteLength(html));
}
for (const page of paths)
  assert(visited.has(new URL(page).pathname), "Orphan " + page);
for (const s of ["guest", "library", "admin"]) {
  const html = (await read(s + "/")).split("</head>")[0];
  assert(html.includes("noindex") && !html.includes('rel="canonical"'));
  if (live)
    assert(
      (await request(root + s + "/", { method: "HEAD" })).headers
        .get("x-robots-tag")
        ?.includes("noindex"),
    );
}
if (live) {
  const start = await fetch(origin, { redirect: "manual" });
  assert.equal(start.status, 308);
  assert.equal(new URL(start.headers.get("location"), origin).href, root);
  assert.equal(
    (await (await request(origin + "/sitemap.xml")).text()).trim(),
    map.trim(),
  );
  assert.equal(
    (await (await request(root + indexKey + ".txt")).text()).trim(),
    indexKey,
  );
  const rss = await (await request(origin + "/field-notes.xml")).text();
  const count = rss.split("<item>").length - 1;
  const today = due().length;
  assert(
    count === today || (count === today - 1 && Date.now() % 86400000 < 960000),
  );
  for (const p of due().slice(0, count))
    assert(
      rss.includes(">" + p.id + "</guid>") &&
        rss.includes(
          root + "guides/" + p.link.replaceAll("&", "&amp;") + "</link>",
        ),
    );
  assert(!rss.includes("/guest/") && !rss.includes("/api/"));
  for (const name of ["A4", "Letter"])
    assert(
      (
        await request(root + "field/AlbumDays-" + name + ".pdf", {
          method: "HEAD",
        })
      ).headers
        .get("content-type")
        ?.includes("pdf"),
    );
  const missing = await fetch(root + "field-not-found-check/", {
    redirect: "manual",
  });
  assert.equal(missing.status, 404);
}
const summary = {
  live,
  root,
  at: new Date().toISOString(),
  publicPages: paths.length,
  protectedShells: 3,
  descriptions: descriptions.size,
  cards: codes.length,
  structuredDocuments: schema,
  videoPages: reels.length,
  internalLinks: links,
  maxBytes,
  feedExpected: live ? due().length : null,
};
privateFile(live ? "live-audit" : "build-audit", { ...summary, digests });
console.log(summary);
