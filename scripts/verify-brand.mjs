import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import assert from "node:assert/strict";
import config from "../next.config.mjs";

// Run against what Pages will serve, including route payloads, generated
// metadata, alternate entries for errors and CSS content strings.
const output = "out";
const files = readdirSync(output, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) =>
    relative(output, join(entry.parentPath, entry.name)).split(sep).join("/"),
  );
const base = config.basePath;
const text = (path) => readFileSync(join(output, path), "utf8");
const manifest = JSON.parse(text("manifest.webmanifest"));
const target =
  process.env.NEXT_PUBLIC_CLOUD_ORIGIN ||
  process.env.NEXT_PUBLIC_UPGRADE_ORIGIN;
const home = target
  ? target + base + "/"
  : JSON.parse(readFileSync("package.json", "utf8")).homepage;
assert.equal(new URL(home).pathname, base + "/");
assert.equal(manifest.name, "AlbumDays");
assert.equal(manifest.short_name, manifest.name);
assert.equal(manifest.scope, base + "/");
assert.equal(manifest.start_url, manifest.scope);
const sitemap = text("sitemap.xml");
const asset = (url) => {
  const target = new URL(url, home);
  assert(target.href.startsWith(home), "Unexpected asset location " + url);
  const f = join(output, target.pathname.slice(base.length));
  assert(statSync(f).isFile() && statSync(f).size > 0, "Missing asset " + url);
};
for (const { src } of manifest.icons) asset(src);

let scanned = 0;
let pages = 0;
for (const file of files) {
  if (!/\.(html|txt|md|svg|js|css|json|webmanifest|xml)$/i.test(file)) continue;
  const source = text(file);
  scanned++;
  // Existing links and local libraries are persistent identifiers, not UI text.
  const copy = source.replaceAll(base, "").replaceAll("onealbum-v1", "");
  assert.doesNotMatch(copy, /one[ _-]?album|album[ _-]days|lorem ipsum/i, file);
  assert.doesNotMatch(
    copy,
    /\u2014|&(?:mdash|#0*8212|#x0*2014);|\\(?:u\{?2014|0{0,2}2014)|%e2%80%94/i,
    file,
  );
  if (!file.endsWith(".html")) continue;
  pages++;
  const head = source.split("</head>")[0];
  assert.match(head, /<title>[^<]*AlbumDays[^<]*<\/title>/, file);
  assert.equal(head.match(/<link rel="icon"/g)?.length, 2, file);
  for (const tone of ["light", "dark"]) {
    const url = base + "/tab-icons/" + tone + ".png";
    assert(head.includes('href="' + url + '"'), file);
    asset(url);
  }
  for (const [, url] of head.matchAll(
    /<link rel="apple-touch-icon" href="([^"]+)"/g,
  ))
    asset(url);
  const route = file.replace(/index\.html$/, "");
  const hidden =
    /^(guest\/|admin\/|library\/|404\/|404\.html|_not-found\/)$/.test(route);
  assert.equal(head.includes("noindex"), hidden, file);
  if (!hidden) {
    assert(head.includes('rel="canonical" href="' + home + route + '"'), file);
    assert(sitemap.includes("<loc>" + home + route + "</loc>"), file);
  } else {
    assert(!head.includes('rel="canonical"'), file);
    assert(!sitemap.includes("<loc>" + home + route + "</loc>"), file);
  }
  if (!/^(404|_not-found)/.test(route)) {
    const card = head.match(/property="og:image" content="([^"]+)"/)?.[1];
    assert(
      card && head.includes('name="twitter:image" content="' + card + '"'),
      file,
    );
    assert(head.includes('property="og:site_name" content="AlbumDays"'), file);
    asset(card);
  }
}
assert(pages > 0);
console.log(
  "AlbumDays verified " +
    pages +
    " HTML files and scanned " +
    scanned +
    " text assets.",
);
