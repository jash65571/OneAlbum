import { test, expect } from "@playwright/test";
import jsQR from "jsqr";
import sharp from "sharp";
import fs from "node:fs";

async function decode(data: Buffer) {
  const { data: pixels, info } = await sharp(data)
    .resize(800)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return jsQR(new Uint8ClampedArray(pixels), info.width, info.height, {
    inversionAttempts: "dontInvert",
  })?.data;
}
test("every QR silhouette exports a scannable link and remembers the album choice", async ({
  page: p,
  browserName,
}) => {
  const btn = (name: string) => p.getByRole("button", { name, exact: true });
  const url = () =>
    p
      .getByRole("link", { name: "Open guest page" })
      .evaluate((e) => (e as HTMLAnchorElement).href);
  async function exported(kind: "PNG" | "SVG") {
    await btn("Save QR").click();
    const pending = p.waitForEvent("download");
    await p.getByRole("button", { name: new RegExp("^" + kind) }).click();
    const file = await pending;
    expect(file.suggestedFilename()).toMatch(
      new RegExp("\\." + kind.toLowerCase() + "$"),
    );
    expect(file.suggestedFilename()).toMatch(/^AlbumDays-/);
    const data = fs.readFileSync(await file.path());
    if (kind === "SVG") {
      const xml = data.toString();
      expect(xml).toContain('aria-label="AlbumDays"');
      expect(xml).not.toMatch(/<use\b|<image\b|href=|<script\b/);
    }
    const metadata = await sharp(data).metadata();
    expect([metadata.width, metadata.height]).toEqual([2880, 3192]);
    const footer = await sharp(data)
      .extract({ left: 0, top: 2880, width: 2880, height: 312 })
      .greyscale()
      .raw()
      .toBuffer();
    expect(footer.filter((v) => v < 120).length).toBeGreaterThan(18000);
    return decode(data);
  }
  await p.goto("library/?album=como");
  await btn("Share").click();
  await expect(btn("Travel")).toHaveAttribute("aria-pressed", "true");
  const guest = await url();
  expect(guest).toContain("mode=upload");
  for (const name of [
    "Classic",
    "Camera",
    "Travel",
    "Cat",
    "Birthday",
    "Ticket",
    "Bloom",
    "Heart",
  ]) {
    await btn(name).click();
    await expect(btn(name)).toHaveAttribute("aria-pressed", "true");
    for (const format of ["PNG", "SVG"] as const) {
      expect(await exported(format), name + " " + format).toBe(guest);
    }
  }
  await p.getByRole("button", { name: /^Enlarge QR code/ }).click();
  await expect(
    p.getByRole("button", { name: /^Shrink QR code/ }),
  ).toBeVisible();
  await p.keyboard.press("Escape");
  await btn("View only").click();
  expect(await url()).toContain("mode=view");
  expect(await exported("SVG")).toBe(await url());
  await p.emulateMedia({ media: "print" });
  const mark = await p.locator(".sign .brandSymbol").boundingBox();
  const word = await p.locator(".sign .brandWord").boundingBox();
  expect(mark!.x + mark!.width).toBeLessThan(word!.x);
  await p.emulateMedia({ media: null });
  // Playwright exposes PDF generation only through Chromium.
  if (browserName === "chromium") {
    for (const format of ["A4", "Letter"]) {
      const pdf = await p.pdf({ format, printBackground: format === "Letter" });
      expect(
        pdf.toString("latin1").match(/\/Type\s*\/Page\b/g),
        format,
      ).toHaveLength(1);
    }
  }
  await p.reload();
  await btn("Share").click();
  await expect(btn("Heart")).toHaveAttribute("aria-pressed", "true");
});
test("mobile, custom gradient, encoded album name and originals", async ({
  page: p,
}) => {
  const btn = (name: string) => p.getByRole("button", { name, exact: true });
  await p.setViewportSize({ width: 390, height: 844 });
  await p.goto("library/");
  await btn("New album").click();
  await p.getByLabel("Album name").fill("Léa & José • 東京 #1");
  await btn("More colors").click();
  await btn("Gradient").click();
  await btn("Done").click();
  await btn("Create album").click();
  await btn("Share").click();
  await btn("Heart").click();
  const guest = await p
    .getByRole("link", { name: "Open guest page" })
    .evaluate((e) => (e as HTMLAnchorElement).href);
  expect(decodeURIComponent(guest.split("#")[1])).toBe("Léa & José • 東京 #1");
  const dl = p.waitForEvent("download");
  await btn("Save QR").click();
  await p.getByRole("button", { name: /^PNG/ }).click();
  expect(await decode(fs.readFileSync(await (await dl).path()))).toBe(guest);
  await btn("Send originals").click();
  await expect(p.locator(".sign")).toHaveCount(0);
  await expect(
    p.getByText("Add photos or videos to send this album."),
  ).toBeVisible();
  await btn("Collect photos").click();
  await expect(btn("Heart")).toHaveAttribute("aria-pressed", "true");
});
