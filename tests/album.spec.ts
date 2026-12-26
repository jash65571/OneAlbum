import { test, expect } from "@playwright/test";
import fs from "node:fs";
import { unzipSync } from "fflate";
test("create, import, reject renamed duplicate, reopen, export, share and remove", async ({
  page: p,
  browser,
}) => {
  const errors: string[] = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const button = (name: string) => p.getByRole("button", { name, exact: true });
  await p.goto("./");
  await button("Create album").click();
  await p.locator("[name=name]").fill("Road trip");
  await p
    .getByRole("dialog")
    .getByRole("button", { name: "Create album" })
    .click();
  await expect(p.getByRole("heading", { name: "Road trip" })).toBeVisible();
  await button("Add files").click();
  const buffer = fs.readFileSync("public/photos/story2.webp");
  await p.locator("input[type=file]").setInputFiles(
    ["ski.webp", "again.webp"].map((name) => ({
      name,
      buffer,
      mimeType: "image/webp",
    })),
  );
  await button("Add to album").click();
  await expect(p.getByText("Duplicate skipped")).toBeVisible();
  await button("Done").click();
  await p.reload();
  await button("Open ski.webp").click();
  await button("Favorite").click();
  await expect(button("Favorite")).toHaveAttribute("aria-pressed", "true");
  await p.keyboard.press("Escape");
  const wait = p.waitForEvent("download");
  await button("Download all").click();
  const zip = unzipSync(fs.readFileSync(await (await wait).path()));
  expect(Object.keys(zip)).toHaveLength(1);
  expect(Buffer.from(Object.values(zip)[0]).equals(buffer)).toBe(true);
  await button("Share").click();
  await expect(p.locator(".sign .qrArt")).toBeVisible();
  const guest = await p
    .getByRole("link", { name: "Open guest page" })
    .getAttribute("href");
  const other = await browser.newPage();
  await other.goto(new URL(guest!, p.url()).href);
  await expect(other.getByRole("heading", { name: "Road trip" })).toBeVisible();
  await expect(other.getByText(/Files aren’t sent/)).toBeVisible();
  await other
    .locator("input[type=file]")
    .setInputFiles("public/photos/coast0.webp");
  await expect(other.getByText("coast0.webp")).toBeVisible();
  await other.close();
  await p.getByRole("link", { name: "Open guest page" }).click();
  await button("Add photos & videos").click();
  await p
    .locator("input[type=file]")
    .setInputFiles("public/photos/coast0.webp");
  await button("Add to album").click();
  await button("Done").click();
  await p.goBack();
  await expect(p.locator(".tile")).toHaveCount(2);
  await button("Album options").click();
  await button("Delete album").click();
  await button("Delete").click();
  await expect(p.getByText("Your first album starts here")).toBeVisible();
  expect(errors).toEqual([]);
});
test("circles, keyboard navigation, theme and tour", async ({ page: p }) => {
  await p.goto("library/?view=circles");
  await p.getByText("New circle").click();
  await p.locator("[name=name]").fill("Our family");
  await p.getByRole("button", { name: "Create circle" }).click();
  await p.locator("main").getByText("Our family", { exact: true }).click();
  await p.getByRole("button", { name: "Create an album" }).click();
  await p.getByRole("button", { name: "Details" }).click();
  await expect(p.locator("select[name=circle] option:checked")).toHaveText(
    "Our family",
  );
  await p.keyboard.press("Escape");
  await expect(p.locator("dialog")).toHaveCount(1);
  await p.keyboard.press("Escape");
  await expect(p.locator("dialog")).toHaveCount(0);
  await p.keyboard.press("Control+k");
  await p.getByPlaceholder("Find albums, circles and actions").fill("Mia");
  await p.keyboard.press("Enter");
  await expect(p.getByRole("heading", { name: "Mia & Luca" })).toBeVisible();
  await p.getByLabel("Dark mode").click();
  await p.reload();
  await expect(p.locator("html")).toHaveAttribute("data-theme", "dark");
  await p.getByRole("button", { name: "Take a tour" }).click();
  await p.getByText("Next", { exact: true }).click();
  await p.getByText("Next", { exact: true }).click();
  await p.getByText("Finish", { exact: true }).click();
});
test("public routes, anchors and mobile navigation", async ({ page: p }) => {
  await p.setViewportSize({ width: 390, height: 844 });
  for (const path of [
    "./",
    "help/",
    "privacy/",
    "terms/",
    "library/",
    "guest/?album=como&mode=view",
  ]) {
    await p.goto(path);
    await expect(p.locator("h1")).toBeVisible();
    expect(
      await p.evaluate(() => document.body.scrollWidth),
    ).toBeLessThanOrEqual(390);
  }
  await p.goto("./");
  await p.getByRole("button", { name: "Next photo" }).click();
  await expect(p.locator(".transport")).toContainText("08");
  await p.locator(".sampleOpen").click();
  await expect(p.locator(".tile")).toHaveCount(5);
  await p.getByLabel("Menu", { exact: true }).click();
  await p.getByRole("link", { name: "Timeline", exact: true }).click();
  await expect(p.locator("h1")).toHaveText("Timeline");
});
