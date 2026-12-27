import { test, expect } from "@playwright/test";
import jsQR from "jsqr";
import sharp from "sharp";
import { createServer } from "node:http";
import { once } from "node:events";
import serve from "./serve.cjs";

test("interactive invitations show the right event and link to a playable mixed album", async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 390, height: 844 });
  await p.goto("./");
  await p.getByRole("link", { name: "How it works", exact: true }).click();
  for (const [label, album] of [
    ["Wedding", "vows"],
    ["Trip", "como"],
    ["Party", "lisbon"],
  ]) {
    await p.getByRole("button", { name: label, exact: true }).click();
    const sign = p.locator(".demoInvite");
    await expect(sign).toHaveAttribute(
      "href",
      new RegExp("album=" + album + "&mode=upload"),
    );
    const svg = await sign
      .locator(".qrArt")
      .evaluate((el) => new XMLSerializer().serializeToString(el));
    const pixels = await sharp(Buffer.from(svg))
      .resize(820)
      .ensureAlpha()
      .raw()
      .toBuffer();
    expect(jsQR(new Uint8ClampedArray(pixels), 820, 820)?.data).toBe(
      "https://jash65571.github.io/OneAlbum/guest/?album=" +
        album +
        "&mode=upload",
    );
  }
  await p.locator(".demoInvite").click();
  await expect(p.locator(".welcomeBy")).toContainText("Inês");
  await expect(p.locator(".welcomeBook img")).toHaveAttribute(
    "src",
    /lisbon15.webp/,
  );
  await p.getByRole("link", { name: "Open sample album" }).click();
  await expect(p.locator(".tile")).toHaveCount(20);
  await p.getByLabel("Search and filter").click();
  await p.getByRole("button", { name: "Videos", exact: true }).click();
  await expect(p.locator(".tile")).toHaveCount(2);
  for (const name of ["Fireworks over the river", "Golden confetti falling"]) {
    await p.getByRole("button", { name: "Open " + name, exact: true }).click();
    const video = p.locator(".viewer video");
    await expect(video).toHaveAttribute("poster", /webp$/);
    await expect
      .poll(() => video.evaluate((v: HTMLVideoElement) => v.readyState))
      .toBeGreaterThan(0);
    await video.evaluate(async (v: HTMLVideoElement) => {
      v.muted = true;
      await v.play();
    });
    await expect
      .poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime))
      .toBeGreaterThan(0);
    await p.keyboard.press("Escape");
    await expect(video).toHaveCount(0);
  }
  await p
    .getByRole("button", { name: "Open Fireworks over the river" })
    .click();
  await p.getByRole("button", { name: "Play slideshow" }).click();
  await expect
    .poll(() =>
      p
        .locator("video")
        .evaluate((v: HTMLVideoElement) => v.muted && !v.paused),
    )
    .toBe(true);
  // Let the 6.5 second clip finish naturally before verifying advancement.
  await expect(p.locator(".viewer video")).toHaveAttribute(
    "src",
    /confetti.mp4/,
    { timeout: 12000 },
  );
  await p.getByRole("button", { name: "Pause slideshow" }).click();
  await expect
    .poll(() => p.locator("video").evaluate((v: HTMLVideoElement) => v.paused))
    .toBe(true);
});

test("public sample films support seeking and recover from a failed stream", async ({
  page: p,
  request,
}) => {
  const path = "photos/fireworks.mp4";
  const head = await request.head(path);
  const length = Number(head.headers()["content-length"]);
  expect(length).toBeGreaterThan(1_000_000);
  for (const [range, expected, size] of [
    ["0-1", "0-1", 2],
    ["-10", `${length - 10}-${length - 1}`, 10],
    [`${length - 15}-`, `${length - 15}-${length - 1}`, 15],
    [`${length}-`, "*", 0],
    ["17-10", "*", 0],
  ] as const) {
    const res = await request.get(path, {
      headers: { Range: "bytes=" + range },
    });
    expect(res.status()).toBe(size ? 206 : 416);
    expect(res.headers()["content-range"]).toBe(`bytes ${expected}/${length}`);
    expect((await res.body()).length).toBe(size);
  }
  // The native WebKit player can bypass page.route. Give each run an
  // isolated loopback server that really returns 503 for its first source.
  let failed = 0,
    buffered = 0,
    retried = 0;
  const asset = "/OneAlbum/" + path;
  const server = createServer((req, res) => {
    if (req.url === asset) {
      failed++;
      res.writeHead(503, { "Cache-Control": "no-store" });
      return res.end();
    }
    if (req.url === asset + "?buffer=1") buffered++;
    if (req.url === asset + "?retry=1") retried++;
    serve(req, res);
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const addr = server.address();
    if (!addr || typeof addr === "string") throw Error("Missing server");
    await p.goto(
      `http://127.0.0.1:${addr.port}/OneAlbum/library/?album=lisbon`,
    );
    await p
      .getByRole("button", {
        name: "Open Fireworks over the river",
        exact: true,
      })
      .click();
    const clip = p.locator(".viewer video");
    await expect
      .poll(() => clip.evaluate((v: HTMLVideoElement) => v.readyState), {
        timeout: 15000,
      })
      .toBeGreaterThan(0);
    await clip.evaluate(async (v: HTMLVideoElement) => {
      v.muted = true;
      await v.play();
    });
    await expect
      .poll(() => clip.evaluate((v: HTMLVideoElement) => v.currentTime))
      .toBeGreaterThan(0);
    const url = await clip.getAttribute("src");
    expect(failed).toBeGreaterThan(0);
    expect(buffered).toBe(1);
    if (!url?.startsWith("blob:")) {
      expect(url).toBe(asset + "?retry=1");
      expect(retried).toBeGreaterThan(0);
    }
    await p.keyboard.press("Escape");
    await expect(clip).toHaveCount(0);
    if (url?.startsWith("blob:"))
      await expect
        .poll(() =>
          p.evaluate(
            async (src) =>
              fetch(src).then(
                () => true,
                () => false,
              ),
            url,
          ),
        )
        .toBe(false);
  } finally {
    server.close();
    server.closeAllConnections();
  }
});

test("mobile navigation, dark mode, and compact viewports stay inside the page", async ({
  page: p,
}) => {
  await p.goto("./");
  await p.getByRole("button", { name: "Dark mode" }).click();
  for (const [title, route] of [
    ["Features", "features"],
    ["Use cases", "use-cases"],
    ["Pricing", "pricing"],
  ]) {
    await p.setViewportSize({ width: 320, height: 680 });
    await p.getByRole("button", { name: "Menu", exact: true }).click();
    await p.locator("nav").getByRole("link", { name: title }).click();
    await expect(p).toHaveURL(new RegExp(route + "/$"));
    for (const width of [320, 390, 768, 885, 1280]) {
      await p.setViewportSize({ width, height: 780 });
      expect(
        await p.evaluate(() => document.body.scrollWidth - innerWidth),
      ).toBeLessThanOrEqual(1);
    }
  }
  await expect(p.locator("html")).toHaveAttribute("data-theme", "dark");
  await p.getByRole("button", { name: "Create an album" }).click();
  await expect(p.getByLabel("Album name")).toBeVisible();
});

test("a signed invitation carries only the cover style to a different browser", async ({
  page: p,
  browser,
}) => {
  const button = (name: string) => p.getByRole("button", { name, exact: true });
  await p.goto("library/");
  await button("New album").click();
  await p.getByLabel("Album name").fill("Fran & Ella #1");
  await button("Cover photo").click();
  await button("Summer wind").click();
  await button("Create album").click();
  await button("Share").click();
  const link = p.getByRole("link", { name: "Open guest page" });
  expect(await link.getAttribute("href")).not.toContain("host=");
  await p.getByLabel("Host name").fill("Mía & Jo");
  const href = await link.evaluate((e) => (e as HTMLAnchorElement).href);
  expect(href.split("#")[0]).not.toContain("host");
  const other = await browser.newPage();
  await other.goto(href);
  await expect(other.locator(".welcomeBy")).toContainText("Mía & Jo");
  await expect(other.locator(".welcomeBook img")).toHaveAttribute(
    "src",
    /prints\/2.webp/,
  );
  await expect(other.locator("h1")).toHaveText("Fran & Ella #1");
  await expect(other.getByText(/Files aren’t sent/)).toBeVisible();
  await other.close();
});

test("large albums mount nearby rows and keep selections, searches and ordering across the entire set", async ({
  page: p,
  browserName,
}) => {
  // WebKit on Windows can take over a minute to seed 4,000 IndexedDB
  // records. Keep the same interaction and rendering deadlines below.
  if (browserName === "webkit") test.setTimeout(120000);
  await p.goto("library/");
  await p.getByRole("button", { name: "New album", exact: true }).click();
  await p.getByLabel("Album name").fill("Long weekend");
  await p.getByRole("button", { name: "Create album", exact: true }).click();
  await p.getByRole("button", { name: "Manage uploads" }).waitFor();
  await p.evaluate(async (useBuffers) => {
    const id = new URL(location.href).searchParams.get("album");
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("onealbum-v1");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const c = document.createElement("canvas");
    c.width = c.height = 10;
    const thumb = await new Promise<Blob>((res) => c.toBlob((b) => res(b!)));
    // Seed both storage representations. WebKit's private profile does not
    // accept Blob values in IndexedDB.
    const stored = useBuffers
      ? { type: thumb.type, bytes: await thumb.arrayBuffer() }
      : thumb;
    const tx = db.transaction(["media", "files"], "readwrite");
    for (let i = 0; i < 2000; i++) {
      const key = "item" + i;
      tx.objectStore("media").put(
        {
          id: key,
          album: id,
          thumb: stored,
          name: "file" + i + ".png",
          type: "image/png",
          date: 20000 - i,
          by: i % 2 ? "Jo" : "Lila",
          size: thumb.size,
        },
        key,
      );
      tx.objectStore("files").put(stored, key);
    }
    await new Promise<void>((res, rej) => {
      tx.oncomplete = () => res();
      tx.onabort = () => rej(tx.error);
    });
    db.close();
  }, browserName === "webkit");
  await p.reload();
  const grid = p.locator(".tileWindow");
  await expect(grid).toBeVisible();
  await expect(p.locator(".photoLibrary")).toHaveClass(/tight/);
  await p.getByRole("button", { name: "Select", exact: true }).click();
  await p.locator(".tile .mediaBtn").first().click();
  await expect(p.locator(".pickSummary")).toContainText("1 selected");
  await p.keyboard.press("Control+a");
  await expect(p.locator(".pickSummary")).toContainText("2000 selected");
  for (const width of [1360, 390, 320]) {
    await p.setViewportSize({ width, height: 800 });
    await p.evaluate(() =>
      window.scrollTo({ top: document.body.scrollHeight, behavior: "instant" }),
    );
    await expect(p.locator('[data-pick="item1999"]')).toHaveClass(/marked/);
    await expect.poll(() => p.locator(".tile").count()).toBeLessThan(360);
    expect(
      await p
        .locator(".pickBar")
        .evaluate((el) => el.scrollWidth - el.clientWidth),
    ).toBeLessThanOrEqual(1);
    await p.evaluate(() =>
      window.scrollTo({
        top: document.body.scrollHeight * 0.5,
        behavior: "instant",
      }),
    );
    await expect
      .poll(() =>
        p.evaluate(() =>
          document
            .elementFromPoint(innerWidth / 2 + 15, innerHeight / 2)
            ?.closest(".tile")
            ?.classList.contains("marked"),
        ),
      )
      .toBe(true);
    await p.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await expect(p.locator('[data-pick="item0"]')).toHaveClass(/marked/);
  }
  await p.getByLabel("Large thumbnails").click();
  await expect(p.locator(".photoLibrary")).not.toHaveClass(/tight/);
  await p.locator(".personToggle[title=Jo]").click();
  await expect(p.locator(".pickSummary")).toContainText("1000 selected");
  await p.getByLabel("Search and filter").click();
  await p.getByLabel("Search files").fill("file1999.png");
  await expect(p.locator(".tile")).toHaveCount(1);
  await expect(p.locator(".pickSummary")).toContainText("1 selected");
});
