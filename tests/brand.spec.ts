import { test, expect } from "@playwright/test";
import { readFileSync, readdirSync } from "node:fs";
import { unzipSync } from "fflate";
import sharp from "sharp";
import { base, kitPath, site } from "../components/data";
import pages from "../growth/pages.json";

test("the brand page and ZIP contain every original without loading large PNGs on page view", async ({
  page,
}) => {
  const loads: string[] = [];
  page.on("request", (request) => loads.push(request.url()));
  await page.goto("brand-kit/");
  await expect(page.locator("main h1")).toHaveText("Brand kit.");
  const root = "public" + kitPath;
  const paths = readdirSync(root, { recursive: true, encoding: "utf8" })
    .filter((path) => /\.(ico|png|svg)$/.test(path))
    .map((path) => path.replaceAll("\\", "/"));
  const links = await page
    .locator(".brandKit section a[download]")
    .evaluateAll((links) => links.map((a) => a.getAttribute("href")));
  expect(links.sort()).toEqual(
    paths.map((path) => base + kitPath + "/" + path).sort(),
  );
  expect(
    loads.some((url) => /\/ultra-hd\/|\/previews\/|\.zip$/i.test(url)),
  ).toBeFalsy();
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download all" }).click();
  const files = unzipSync(readFileSync(await (await download).path()));
  expect(Object.keys(files)).toHaveLength(paths.length + 1);
  for (const path of [...paths, "README.md"]) {
    const bytes = files["AlbumDays-Ultra-HD/" + path];
    expect(readFileSync(root + "/" + path).equals(bytes), path).toBeTruthy();
  }
});

test("shared pages use branded previews and private routes stay out of search", async ({
  request,
}) => {
  for (const route of [
    "",
    "brand-kit/",
    "features/",
    "use-cases/",
    "pricing/",
    "help/",
    "terms/",
    "refunds/",
    "acceptable-use/",
    "support/",
    "admin/",
    "privacy/",
    "library/",
    "guest/",
  ]) {
    const html = await (await request.get("./" + route)).text();
    const privatePage = ["guest/", "library/", "admin/"].includes(route);
    expect(html).toMatch(/<title>[^<]*AlbumDays[^<]*<\/title>/);
    const image =
      site +
      kitPath +
      "/previews/albumdays-" +
      (privatePage ? "dark" : "light") +
      "-theme-3840x2160.png";
    expect(html).toContain('property="og:image" content="' + image + '"');
    expect(html).toContain('name="twitter:image" content="' + image + '"');
    expect(html).toContain(
      'property="og:url" content="' + site + "/" + route + '"',
    );
    expect(html.match(/<link rel="icon"/g)).toHaveLength(2);
    expect(html).toContain(base + "/tab-icons/light.png");
    expect(html).toContain(base + "/tab-icons/dark.png");
    expect(html.includes("noindex")).toBe(privatePage);
    expect(html.includes('rel="canonical"')).toBe(!privatePage);
  }
});

test("the tab follows browser color changes independently of the page", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("./");
  const active = () =>
    page
      .locator('head link[rel="icon"]')
      .evaluateAll((links) =>
        links
          .filter(
            (link) => matchMedia(link.getAttribute("media") || "all").matches,
          )
          .map((link) => link.getAttribute("href")),
      );
  const dark = base + "/tab-icons/dark.png";
  const light = base + "/tab-icons/light.png";
  await expect.poll(active).toEqual([dark]);
  await page.getByRole("button", { name: "Dark mode" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect.poll(active).toEqual([dark]);
  await page.emulateMedia({ colorScheme: "light" });
  await expect.poll(active).toEqual([light]);
  await page.locator(".head").getByRole("link", { name: "Features" }).click();
  await expect(page).toHaveURL(/features\/$/);
  await expect.poll(active).toEqual([light]);
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(active).toEqual([dark]);
  for (const url of [dark, light]) {
    const response = await page.request.get(url);
    expect(response.headers()["content-type"]).toContain("image/png");
    const { data, info } = await sharp(await response.body())
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    expect([info.width, info.height]).toEqual([96, 96]);
    const surface = (5 * info.width + 48) * 4;
    const symbol = (26 * info.width + 48) * 4;
    expect(data[3]).toBe(0);
    expect(data[surface + 3]).toBe(255);
    const contrast = data[symbol] - data[surface];
    expect(url === dark ? contrast : -contrast).toBeGreaterThan(200);
  }
});

test("logo follows the theme and fits narrow headers", async ({ page }) => {
  await page.goto("./");
  await page.setViewportSize({ width: 320, height: 710 });
  await expect(page.locator('.still[aria-pressed="true"]')).toBeInViewport();
  const logo = page.locator("header .logo .lockup");
  await expect(logo).toHaveCSS("color", "rgb(25, 25, 24)");
  await page.getByRole("button", { name: "Dark mode" }).click();
  await expect(logo).toHaveCSS("color", "rgb(247, 246, 237)");
  for (const route of [
    "./",
    "library/",
    "brand-kit/",
    "guest/?album=como&mode=upload",
  ]) {
    await page.goto(route);
    const img = page.locator(".logo .lockup").first();
    await expect(img).toHaveCSS("color", "rgb(247, 246, 237)");
    await expect(img).toHaveAccessibleName("AlbumDays");
    await expect(img.locator(".brandSymbol")).toBeVisible();
    await expect(img.locator(".brandWord")).toBeVisible();
    expect(await page.evaluate(() => document.body.scrollWidth)).toBe(320);
  }
});

test("the vector logo keeps its spacing, mobile menus expose both themes and return focus", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("privacy/");
  const menu = page.getByRole("button", { name: "Menu" });
  await menu.click();
  await expect(page.locator("header nav a").first()).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu).toBeFocused();
  await menu.click();
  await page.getByRole("button", { name: "Dark mode" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(menu).toHaveAttribute("aria-expanded", "false");
  for (const width of [320, 390, 768, 1024, 1440, 2560]) {
    await page.setViewportSize({ width, height: 900 });
    for (const parent of ["header", "footer"]) {
      const logo = page.locator(parent + " .lockup");
      const mark = await logo.locator(".brandSymbol").boundingBox();
      const word = await logo.locator(".brandWord").boundingBox();
      expect(mark!.width).toBeGreaterThan(15);
      expect(mark!.x + mark!.width).toBeLessThan(word!.x);
      expect(word!.x + word!.width).toBeLessThan(width);
      // The final letter has a descender. Check the center of the letter bodies.
      const delta =
        mark!.y + mark!.height / 2 - (word!.y + word!.height * 0.39);
      expect(Math.abs(delta)).toBeLessThan(1);
    }
  }
});

test("installed identity, linked assets and error recovery use the shared brand", async ({
  page,
  request,
}) => {
  const manifest = await (await request.get("manifest.webmanifest")).json();
  expect(manifest).toMatchObject({
    name: "AlbumDays",
    short_name: "AlbumDays",
    scope: base + "/",
    start_url: base + "/",
    id: base + "/",
  });
  expect(
    manifest.icons.some((i: { purpose?: string }) => i.purpose === "maskable"),
  ).toBe(true);
  for (const { src } of manifest.icons)
    expect((await request.get(src)).ok()).toBe(true);
  const map = await (await request.get("sitemap.xml")).text();
  expect(map.match(/<loc>/g)).toHaveLength(pages.length);
  for (const path of ["support/", "acceptable-use/", "refunds/"])
    expect(map).toContain("/" + path + "</loc>");
  expect(map).not.toMatch(/\/(?:guest|library|admin)\//);
  await page.goto("404.html");
  await expect(page).toHaveTitle("Page not found · AlbumDays");
  await expect(page.locator("meta[name=robots]")).toHaveAttribute(
    "content",
    /noindex/,
  );
  await page
    .locator("header")
    .getByRole("link", { name: "AlbumDays home" })
    .click();
  await expect(page.locator(".hero")).toBeVisible();
  const graph = await page
    .locator('script[type="application/ld+json"]')
    .evaluate((el) => JSON.parse(el.textContent!)["@graph"]);
  expect(graph.map((item: { name: string }) => item.name)).toEqual([
    "AlbumDays",
    "AlbumDays",
    "AlbumDays",
  ]);
  expect(graph[0].logo).toContain("albumdays-logo-2048w.png");
});

test("the mobile strip starts centered and keyboard selection follows the active frame", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("./");
  const font = page.locator('link[rel="preload"][as="font"]');
  await expect(font).toHaveCount(1);
  await expect(font).toHaveAttribute("href", /inter-latin-wght-normal\.[a-f0-9]+\.woff2$/);
  await expect(page.locator('.still img[fetchpriority="high"]')).toHaveCount(3);
  const active = page.locator('.still[aria-pressed="true"]');
  await expect(active).toBeInViewport();
  await active.focus();
  const first = await active.getAttribute("aria-label");
  await page.keyboard.press("ArrowRight");
  await expect(active).toBeFocused();
  expect(await active.getAttribute("aria-label")).not.toBe(first);
  await expect(active).toBeInViewport();
});
