import { issues } from "./editions.mjs";
import { root, guides, hash, atomic, validate } from "./config.mjs";
import { zipSync, unzipSync, strToU8 } from "fflate";
import sharp from "sharp";
import fs from "node:fs";
import assert from "node:assert/strict";
validate();
const files = {};
const csv = [
  [
    "Date UTC",
    "Series",
    "Number",
    "Title",
    "Copy",
    "Public link",
    "Graphic",
    "Image description",
    "Film",
    "Captions",
    "Delivery",
  ],
];
const rows = [];
const add = (k, s) => (files[k] = strToU8(s));
const esc = (s) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
for (const i of issues) {
  const weekly = i.kind === "Week";
  const n = String(i.number).padStart(2, "0"),
    id = (weekly ? "week-" : "day-") + n;
  const date = new Date(i.at).toISOString().slice(0, 10);
  const img = "cards/" + id + ".jpg";
  const g = guides.find((g) => g.slug === i.slug);
  const picture = fs.readFileSync(
    (weekly ? ".growth/weekly/" : "public/field/notes/") + n + ".jpg",
  );
  const meta = await sharp(picture).metadata();
  assert(meta.width === 1080 && meta.height === 1350);
  files[img] = picture;
  const alt = i.title + ". " + g.alt + ". " + i.text;
  const url =
    root +
    "guides/" +
    i.slug +
    "/?via=social" +
    (weekly ? "" : "&day=" + i.number);
  const caption = i.title + "\n\n" + i.text + "\n\n" + url;
  let movie = "",
    captions = "";
  if (!weekly && fs.existsSync("public/field/notes/" + n + ".mp4")) {
    movie = "films/" + id + ".mp4";
    captions = "films/" + id + ".vtt";
    files[movie] = fs.readFileSync("public/field/notes/" + n + ".mp4");
    files[captions] = fs.readFileSync("public/field/notes/" + n + ".vtt");
  }
  csv.push([
    date,
    i.kind,
    n,
    i.title,
    i.text,
    url,
    img,
    alt,
    movie,
    captions,
    "Website and feed only. External use needs approval.",
  ]);
  rows.push(
    '<article><a href="' +
      img +
      '"><img loading="lazy" width="1080" height="1350" alt="' +
      esc(alt) +
      '" src="' +
      img +
      '"></a><div><small>' +
      i.kind +
      " " +
      n +
      " / " +
      date +
      "</small><h2>" +
      esc(i.title) +
      "</h2><p>" +
      esc(i.text) +
      '</p><a href="' +
      esc(url) +
      '">Public guide</a>' +
      (movie
        ? ' · <a href="' +
          movie +
          '">Film</a> · <a href="' +
          captions +
          '">Captions</a>'
        : "") +
      "<details><summary>Copy for review</summary><pre>" +
      esc(caption) +
      "</pre></details></div></article>",
  );
}
for (const format of ["Letter", "A4"])
  files["partners/AlbumDays-" + format + ".pdf"] = fs.readFileSync(
    "public/field/AlbumDays-" + format + ".pdf",
  );
for (const role of ["planner", "venue", "photographer", "creator"]) {
  const links = guides.filter((g) =>
    [
      "qr-code-checker",
      "event-printables",
      "guest-photo-wording",
      "photo-qr-sign",
      "download-event-photos",
      "private-photo-sharing",
    ].includes(g.slug),
  );
  add(
    "partners/" + role + ".txt",
    [
      "AlbumDays / Public handoff for the " + role,
      "Keep account access with the host. These resources never open a guest album. There is no commission. Disclose business relationships and ask permission before sharing.",
      ...links.map(
        (g) => g.title + "\n" + root + "guides/" + g.slug + "/?via=" + role,
      ),
    ].join("\r\n\r\n"),
  );
}
const column = (s) =>
  '"' + (/^[=+@-]/.test(s) ? "'" : "") + s.replaceAll('"', '""') + '"';
add(
  "calendar.csv",
  "\ufeff" + csv.map((line) => line.map(column).join(",")).join("\r\n"),
);
files["albumdays.svg"] = fs.readFileSync(
  "public/brand/AlbumDays-Ultra-HD/svg/albumdays-logo-light-theme.svg",
);
add(
  "index.html",
  '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>AlbumDays | Field notes</title><style>body{font:17px/1.48 system-ui;background:#f7f6f2;color:#202220;max-width:1080px;margin:6vw auto;padding:0 6vw}body>img{width:166px}h1,h2{font-weight:540;line-height:1.01;letter-spacing:-.055em}h1{font-size:clamp(46px,7vw,96px)}h2{font-size:clamp(28px,4vw,56px);margin:22px 0}p{max-width:58ch}article{display:grid;grid-template-columns:1fr 1.35fr;gap:6vw;align-items:center;padding:44px 0;border-bottom:1px solid #ccc}a{color:inherit;text-underline-offset:4px}article img{max-width:100%;height:auto;box-shadow:0 8px 22px #1c27251a}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit}summary{margin-top:24px;cursor:pointer}article>div{min-width:0}@media(max-width:650px){article{grid-template-columns:1fr}}</style><img src="albumdays.svg" alt="AlbumDays"><h1>Field notes</h1><p>30 days, then 52 weeks. Each date is the public website and RSS schedule in UTC. Open a card for its print resolution. The calendar includes public links, captions and image descriptions.</p><p>External delivery is off. Review the specific account, permissions, rights, platform limits and disclosure before a post. Use the website once approved for that channel. Avoid sharing any private invitation.</p><a href="calendar.csv">Open the full calendar</a>' +
    rows.join("") +
    "</html>",
);
add(
  "checksums.json",
  JSON.stringify(
    Object.fromEntries(
      Object.entries(files).map(([path, buf]) => [path, hash(buf)]),
    ),
    null,
    2,
  ),
);
const archive = zipSync(files, { level: 1 });
const restored = unzipSync(archive);
for (const [k, v] of Object.entries(files))
  assert.equal(hash(restored[k]), hash(v));
atomic(".growth/AlbumDays-Field-Notes.zip", archive);
console.log(
  issues.length,
  "issues,",
  Object.keys(files).length,
  "files checked,",
  archive.byteLength,
  "bytes",
);
