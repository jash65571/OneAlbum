import { test, expect } from "@playwright/test";
import { readFileSync, readdirSync } from "node:fs";
import { unzipSync } from "fflate";
import { base, kitPath, site } from "../components/data";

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
    "privacy/",
    "library/",
    "guest/",
  ]) {
    const html = await (await request.get("./" + route)).text();
    const privatePage = ["guest/", "library/"].includes(route);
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
    expect(html).toContain("/favicon/favicon-adaptive.svg");
    expect(html.includes("noindex")).toBe(privatePage);
    expect(html.includes('rel="canonical"')).toBe(!privatePage);
  }
});

test("logo follows the theme and fits narrow headers", async ({ page }) => {
  await page.goto("./");
  await page.setViewportSize({ width: 320, height: 710 });
  await expect(page.locator('.still[aria-pressed="true"]')).toBeInViewport();
  const logo = page.locator("header .logo img:visible");
  await expect(logo).toHaveAttribute("data-tone", "light");
  await page.getByRole("button", { name: "Dark mode" }).click();
  await expect(logo).toHaveAttribute("data-tone", "dark");
  for (const route of [
    "./",
    "library/",
    "brand-kit/",
    "guest/?album=como&mode=upload",
  ]) {
    await page.goto(route);
    const img = page.locator(".logo img:visible").first();
    await expect(img).toHaveAttribute("data-tone", "dark");
    await img.evaluate((el: HTMLImageElement) => el.decode());
    expect(await page.evaluate(() => document.body.scrollWidth)).toBe(320);
  }
});
