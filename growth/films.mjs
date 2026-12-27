import { chromium } from "playwright";
import fs from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import plan from "./campaign.json" with { type: "json" };
const out = ".growth/studio",
  shots = ".growth/scenes";
fs.mkdirSync(shots, { recursive: true });
fs.mkdirSync(out, { recursive: true });
const origin =
  process.env.NEXT_PUBLIC_CLOUD_ORIGIN ||
  "https://albumdays.jash65571.workers.dev";
const url = origin + "/OneAlbum/";
if (
  !fs
    .readFileSync("out/index.html", "utf8")
    .includes("jash65571.github.io/OneAlbum/")
)
  throw Error("Use the static sample build for capture");
const browser = await chromium.launch(
  process.platform === "win32" ? { channel: "msedge" } : {},
);
const encode = process.env.ALBUMDAYS_FFMPEG || "ffmpeg";
const font = fs
  .readFileSync(
    "node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2",
  )
  .toString("base64");
const logo = fs
  .readFileSync(
    "public/brand/AlbumDays-Ultra-HD/svg/albumdays-logo-dark-theme.svg",
  )
  .toString("base64");
const ids = plan.posts
  .filter((x) => x.format === "reel")
  .map((x) => String(x.day).padStart(2, "0"));
const steps = {
  "01": [
    "Open your wedding album.",
    "Share a collection code.",
    "Test the print on a second phone.",
  ],
  "06": [
    "Start with the host’s book.",
    "Collect photos privately.",
    "Share a separate viewer link.",
  ],
  10: [
    "Keep your originals.",
    "Check the file count.",
    "Play the longest clip before cleanup.",
  ],
  15: [
    "Estimate space before you print.",
    "Change the guest count.",
    "Save room for video.",
  ],
  22: [
    "Paste your collection link.",
    "Choose the paper tone.",
    "Keep the white margin when printing.",
  ],
  29: [
    "Try the guest invitation.",
    "Pick one test picture.",
    "Ask the host to confirm it arrived.",
  ],
};
try {
  const p = await browser.newPage({
    viewport: { width: 390, height: 765 },
    deviceScaleFactor: 2,
    reducedMotion: "reduce",
  });
  await p.route("**/*", async (r) => {
    const u = new URL(r.request().url());
    if (!u.href.startsWith(url)) return r.abort();
    let file = path.resolve(
      "out",
      decodeURIComponent(u.pathname.slice(10)) +
        (u.pathname.endsWith("/") ? "index.html" : ""),
    );
    if (
      !file.startsWith(path.resolve("out") + path.sep) ||
      !fs.existsSync(file) ||
      !fs.statSync(file).isFile()
    )
      return r.abort();
    return r.fulfill({ path: file });
  });
  const render = await browser.newPage({
    viewport: { width: 1080, height: 1920 },
  });
  const go = async (s) => {
    await p.goto(url + s);
    await p.waitForTimeout(450);
  };
  const button = (name) => p.getByRole("button", { name, exact: true });
  const center = async (sel) =>
    p
      .locator(sel)
      .first()
      .evaluate((e) =>
        e.scrollIntoView({ block: "center", behavior: "instant" }),
      );
  const capture = async (day, i) => {
    await p.waitForTimeout(315);
    const data = (await p.screenshot()).toString("base64");
    const title = steps[day][i];
    const layout =
      "<style>@font-face{font-family:Inter;src:url(data:font/woff2;base64," +
      font +
      ");font-weight:100 900}*{box-sizing:border-box}body{font-family:Inter;color:#f6f5ed;background:#17201f;padding:100px 112px 0 82px;margin:0}header{display:flex;justify-content:space-between;align-items:center;font-weight:500;font-size:30px;letter-spacing:-.03em}h1{font-size:74px;line-height:1.02;letter-spacing:-.068em;font-weight:520;max-width:890px;height:235px;margin:42px 0 25px;display:flex;align-items:center;text-wrap:balance}article{width:600px;border:5px solid #eeeeea4a;border-radius:36px;overflow:hidden;margin:auto;box-shadow:0 24px 50px #1115}article img{width:100%;display:block}footer{text-align:center;font-size:28px;margin-top:34px;letter-spacing:-.02em}</style>";
    await render.setContent(
      layout +
        '<header><img width="248" alt="AlbumDays" src="data:image/svg+xml;base64,' +
        logo +
        '"><span>FIELD NOTES &nbsp; / &nbsp; ' +
        day +
        "</span></header><h1>" +
        title +
        '</h1><article><img src="data:image/png;base64,' +
        data +
        '"></article><footer>' +
        (day === "22"
          ? "Example code opens the field guide"
          : day === "15"
            ? "Estimates only · Check your remaining space"
            : "Sample album · AlbumDays") +
        "</footer>",
    );
    await render.evaluate(() => document.fonts.ready);
    if (
      await render.evaluate(
        () =>
          document.body.scrollHeight > innerHeight ||
          document.querySelector("h1").scrollHeight > 235,
      )
    )
      throw Error("Caption overflow " + day);
    await render.screenshot({ path: shots + "/" + day + "-" + i + ".png" });
  };
  p.setDefaultTimeout(8000);
  for (const day of ids) {
    if (process.argv.includes("--encode")) break;
    if (day === "01" || day === "06") {
      await go("library/?album=" + (day === "01" ? "vows" : "como"));
      await button("Share").waitFor();
      await capture(day, 0);
      await button("Share").click();
      await button("View only").waitFor();
      await capture(day, 1);
      if (day === "06") await button("View only").click();
      else await p.getByRole("button", { name: /^Enlarge QR code/ }).click();
      await capture(day, 2);
    } else if (day === "10") {
      await go("library/?album=lisbon");
      await button("Share").waitFor();
      await capture(day, 0);
      await p.mouse.wheel(0, 600);
      await capture(day, 1);
      await go("guides/download-event-photos/");
      await center(".jBody section:nth-child(2)");
      await capture(day, 2);
    } else if (day === "15") {
      await go("guides/event-photo-storage/");
      await center(".jInputs");
      await capture(day, 0);
      await p
        .getByRole("spinbutton", { name: "Guests", exact: true })
        .fill("80");
      await capture(day, 1);
      await center("output");
      await capture(day, 2);
    } else if (day === "22") {
      await go("guides/photo-qr-sign/");
      await p.getByLabel("Guest link").fill(url + "guides/");
      await center(".jInputs");
      await capture(day, 0);
      await p.getByRole("combobox", { name: "Paper" }).selectOption("garden");
      await center(".jInputs button");
      await capture(day, 1);
      await center(".jSign");
      await capture(day, 2);
    } else if (day === "29") {
      await go("guest/?album=coast&mode=upload");
      await p
        .getByRole("button", { name: /Add photos/ })
        .click({ trial: true });
      await capture(day, 0);
      await p.getByRole("button", { name: /Add photos/ }).click();
      await capture(day, 1);
      await p
        .locator("input[type=file]")
        .last()
        .setInputFiles("public/photos/coast3.webp");
      await capture(day, 2);
    }
    console.log("Captured", day);
  }
} finally {
  await browser.close();
}
for (const day of ids) {
  const input = [],
    filter = [];
  for (let i = 0; i < 3; i++) {
    input.push(
      "-loop",
      "1",
      "-t",
      "4",
      "-framerate",
      "24",
      "-i",
      shots + "/" + day + "-" + i + ".png",
    );
    filter.push(
      "[" +
        i +
        ":v]format=yuv420p,fade=in:d=0.15,fade=out:st=3.82:d=0.18[v" +
        i +
        "]",
    );
  }
  filter.push("[v0][v1][v2]concat=n=3:v=1:a=0[out]");
  const name = out + "/" + day + ".mp4";
  const run = (args) => {
    const r = spawnSync(encode, ["-nostdin", "-loglevel", "error", ...args], {
      encoding: "utf8",
    });
    if (r.status !== 0 || r.stderr)
      throw Error(r.stderr || "Install FFmpeg with libx264");
  };
  run([
    "-y",
    ...input,
    "-filter_complex",
    filter.join(";"),
    "-map",
    "[out]",
    "-an",
    "-threads",
    "3",
    "-c:v",
    "libx264",
    "-crf",
    "18",
    "-preset",
    "veryfast",
    "-movflags",
    "+faststart",
    name,
  ]);
  run(["-i", name, "-f", "null", "-"]);
  fs.writeFileSync(
    out + "/" + day + ".vtt",
    "WEBVTT\n\n" +
      steps[day]
        .map(
          (s, i) =>
            "00:00:" +
            String(i * 4).padStart(2, "0") +
            ".000 --> 00:00:" +
            String(i * 4 + 4).padStart(2, "0") +
            ".000\n" +
            s +
            "\n",
        )
        .join("\n"),
  );
  console.log("Checked", name);
}
