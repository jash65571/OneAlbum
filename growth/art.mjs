import { chromium } from "playwright";
import fs from "node:fs";
import sharp from "sharp";

import guides from "./guides.json" with { type: "json" };
import plan from "./campaign.json" with { type: "json" };

import weeklies from "./weekly.json" with { type: "json" };
const weekly = process.argv.includes("--weekly");
const full = weekly || process.argv.includes("--campaign");
const out = weekly
  ? ".growth/weekly"
  : full
    ? ".growth/studio"
    : "public/field";
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch(
  process.platform === "win32" ? { channel: "msedge" } : {},
);
const img = (path, type) =>
  "data:" + type + ";base64," + fs.readFileSync(path).toString("base64");
const font = img(
  "node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2",
  "font/woff2",
);
const logo = img(
  "public/brand/AlbumDays-Ultra-HD/svg/albumdays-logo-light-theme.svg",
  "image/svg+xml",
);
const photo = (g) => img("public/photos/" + g.photo + ".webp", "image/webp");
const safe = (s) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const style =
  '<meta charset="utf-8"/><style>@font-face{font-family:Inter;src:url(' +
  font +
  ");font-weight:100 900}*{box-sizing:border-box}body{margin:0;font-family:Inter,sans-serif;color:#191918;letter-spacing:-.03em;background:#f8f7f3}h1,h2,p{margin:0}h1,h2{font-weight:520;letter-spacing:-.066em;line-height:1.02;text-wrap:balance}img{display:block}.brand{width:210px}small{display:block;color:#555953;font-weight:520;letter-spacing:-.02em}</style>";
const mark = '<img class="brand" alt="AlbumDays" src="' + logo + '"/>';
try {
  const p = await browser.newPage();
  async function frame(html, w, h, path) {
    await p.setViewportSize({ width: w, height: h });
    await p.setContent(style + html);
    await p.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([...document.images].map((i) => i.decode()));
    });
    if (
      await p.evaluate(
        () =>
          document.body.scrollWidth > innerWidth ||
          document.body.scrollHeight > innerHeight ||
          [...document.querySelectorAll("[data-fit]")].some(
            (el) => el.scrollHeight > el.clientHeight + 1,
          ),
      )
    )
      throw Error("Reflow " + path);
    await p.screenshot({ path, type: "jpeg", quality: 94 });
  }
  if (!full) {
    for (const g of guides) {
      if (
        process.argv.includes("--missing") &&
        fs.existsSync(out + "/" + g.slug + ".jpg")
      )
        continue;
      const tint = (
        await sharp("public/photos/" + g.photo + ".webp")
          .resize(1, 1)
          .removeAlpha()
          .raw()
          .toBuffer()
      ).subarray(0, 3);
      const tone =
        "rgb(" +
        Array.from(tint, (n) => Math.round(n * 0.16 + 213)).join(",") +
        ")";
      await frame(
        "<style>body{padding:60px 50px 55px 68px;background:" +
          tone +
          "}h1{width:590px;height:352px;display:flex;align-items:center;font-size:68px}small{font-size:24px;margin-top:37px}.cover{width:423px;height:510px;position:absolute;top:57px;right:62px;object-fit:cover;transform:rotate(3deg);border:10px solid #fff;box-shadow:0 15px 36px #33221930}</style>" +
          mark +
          "<h1 data-fit>" +
          safe(g.title) +
          "</h1><small>Field guide &nbsp; / &nbsp; " +
          safe(g.section) +
          '</small><img class="cover" src="' +
          photo(g) +
          '">',
        1200,
        630,
        out + "/" + g.slug + ".jpg",
      );
    }
    const prompts = [
      [
        "From your seat",
        "Catch a little detail the host might have missed. A place card, a fold of linen, a trail of petals.",
      ],
      [
        "Like old times",
        "Find two people who go way back. Ask them if they would like a picture together.",
      ],
      [
        "In motion",
        "Show us something on the move. A turn on the dance floor, a toast or a wave from the next table.",
      ],
      [
        "A color story",
        "Pick one color from the flowers and find it somewhere unexpected.",
      ],
    ];
    const hunt = [
      "A detail smaller than your thumb",
      "Two matching colors at different tables",
      "A reflection in a glass or a window",
      "The meal before the first bite",
      "Something handmade",
      "A shadow with an interesting shape",
      "A trail of shoes or a twirl of fabric",
      "A guest who wants to be in the picture",
    ];
    const checks = [
      "Agree who keeps the originals. Use their account.",
      "Check remaining space, review settings and link expiry.",
      "Choose Collect photos. Print a trial copy.",
      "Scan on mobile data and confirm a test photo arrived.",
      "Offer the link privately to guests who cannot scan.",
      "Review contributions before sharing the gallery.",
      "Take down signs. Pause uploads or reset guest links.",
      "Open the ZIP and verify a separate backup.",
    ];
    for (const size of ["A4", "Letter"]) {
      if (
        process.argv.includes("--missing") &&
        fs.existsSync(out + "/AlbumDays-" + size + ".pdf")
      )
        continue;
      const w = size === "A4" ? 210 : 215.9,
        h = size === "A4" ? 297 : 279.4;
      const header = (title) =>
        "<header>" + mark + "<small>" + title + "</small></header>";
      const sheet = (title, sub, lines, end) =>
        "<section>" +
        header("Field guide / Event kit") +
        "<h1>" +
        title +
        "</h1><p>" +
        sub +
        "</p>" +
        lines
          .map((line) => '<div class="check"><i></i>' + line + "</div>")
          .join("") +
        "<footer>" +
        end +
        "</footer></section>";
      await p.setContent(
        style +
          "<style>@page{size:" +
          w +
          "mm " +
          h +
          "mm;margin:0}body{background:white}section{page-break-after:always;width:" +
          w +
          "mm;height:" +
          (h - 0.4) +
          "mm;padding:16mm;position:relative}section:last-child{page-break-after:auto}header{display:flex;justify-content:space-between;align-items:center;padding-bottom:6mm;border-bottom:1px solid #ccc}header small{font-size:11pt}h1{font-size:37pt;margin-top:13mm}p{font-size:14pt;line-height:1.5;margin:5mm 0 8mm;letter-spacing:-.017em}h2{font-size:25pt}.brand{width:36mm}.grid{display:grid;grid-template-columns:1fr 1fr;grid-template-rows:1fr 1fr;height:79%;margin-top:9mm;border:1px dashed #999}.grid div{padding:8mm;display:flex;align-items:start;justify-content:center;flex-direction:column;border:1px dashed #bbb}.grid small{margin-bottom:8mm}.grid p{font-size:12pt}.grid b{font-size:10pt;font-weight:500}.check{display:flex;align-items:center;border-bottom:1px solid #ccc;min-height:15mm;font-size:13pt}.check i{border:1px solid #777;height:5mm;width:5mm;margin-right:4mm;flex-shrink:0}footer{position:absolute;bottom:14mm;left:16mm;right:16mm;color:#454540;font-size:11pt;line-height:1.4}</style><section>" +
          header("Cut along the dotted lines") +
          '<div class="grid">' +
          prompts
            .map(
              ([title, copy], i) =>
                "<div><small>Photo prompt / 0" +
                (i + 1) +
                "</small><h2>" +
                title +
                "</h2><p>" +
                copy +
                "</p><b>Share with your host if you like.</b></div>",
            )
            .join("") +
          "</div><footer>Place these beside your own photo collection sign. Ask before photographing people.</footer></section>" +
          sheet(
            "Ten minutes, eight pictures.",
            "Work in pairs. Choose as many details as you like. Ask permission before taking a portrait and skip anything that interrupts the event.",
            hunt,
            "Pick one favorite together. Show it to your host or ask for the private upload link.",
          ) +
          sheet(
            "The photo handoff.",
            "Host ___________________________________ &nbsp; Date ______________<br>Collection closes _________________________",
            checks,
            "Keep passkeys and recovery codes private. Never write them on a shared checklist.",
          ),
      );
      await p.evaluate(() => document.fonts.ready);
      const pdf = await p.pdf({
        preferCSSPageSize: true,
        printBackground: true,
        path: out + "/AlbumDays-" + size + ".pdf",
      });
      if (pdf.toString("latin1").match(/\/Type\s*\/Page\b/g)?.length !== 3)
        throw Error("Paper overflow");
    }
  } else {
    for (const note of weekly ? weeklies : plan.posts) {
      const g = guides.find((x) => x.slug === note.slug);
      const day = String(note.week ?? note.day).padStart(2, "0");
      const body =
        "<style>body{padding:70px;display:flex;flex-direction:column;justify-content:space-between}header{display:flex;justify-content:space-between;align-items:center;font-size:28px}h1{font-size:84px}p{font-size:42px;line-height:1.24;letter-spacing:-.038em}figure{margin:0;display:flex;flex-direction:column;gap:26px}b{font-size:26px;font-weight:520}.banner{width:100%;height:520px;object-fit:cover;border-radius:9px}</style><header>" +
        mark +
        (weekly
          ? "<small>Week &nbsp; / &nbsp; "
          : "<small>Field notes &nbsp; / &nbsp; ") +
        day +
        "</small></header>";
      await frame(
        body +
          (weekly
            ? "<style>h1{font-size:72px}p{font-size:40px}.banner{height:492px}figure{gap:24px}header{font-weight:550}</style>"
            : "") +
          '<style>body{height:1350px}</style><img class="banner" src="' +
          photo(g) +
          '"/><figure><h1>' +
          safe(note.title) +
          "</h1><p>" +
          safe(note.text) +
          "</p></figure><b>" +
          safe(g.section) +
          " &nbsp; / &nbsp; AlbumDays</b>",
        1080,
        1350,
        out + "/" + day + ".jpg",
      );
    }
  }
  console.log(
    "Rendered " +
      (full
        ? weekly
          ? "52 weekly portrait cards"
          : "30 portrait cards"
        : guides.length + " previews and two 3-page kits"),
  );
} finally {
  await browser.close();
}
