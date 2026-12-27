import { gestures } from "./gestures";
import { test, expect, type Page } from "@playwright/test";
import { unzipSync } from "fflate";
import fs from "node:fs";
const btn = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
const gotoTrash = async (p: Page) => {
  await p.getByRole("link", { name: "Trash", exact: true }).click();
  await expect(
    p.getByRole("heading", { name: "Trash", exact: true }),
  ).toBeVisible();
};
async function create(p: Page, name: string) {
  await btn(p, "New album").click();
  await p.getByLabel("Album name").fill(name);
  await btn(p, "Create album").click();
  await expect(p.getByRole("heading", { name, exact: true })).toBeVisible();
  return p.url();
}
async function upload(p: Page, person: string, photos: string[]) {
  await btn(p, "Add files").click();
  await p.getByLabel(/Your name/).fill(person);
  await p
    .locator("input[type=file]")
    .setInputFiles(photos.map((n) => "public/photos/" + n + ".webp"));
  await btn(p, "Add to album").click();
  await expect(p.getByRole("dialog")).toContainText("All files added", {
    timeout: 20000,
  });
  await btn(p, "Done").click();
}
async function confirm(p: Page, name: string) {
  const dialog = p.getByRole("dialog");
  await dialog.getByRole("button", { name, exact: true }).click();
  await expect(dialog).toHaveCount(0);
}

test("drag selection reverses, Shift extends and only filtered results are exported", async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 1366, height: 940 });
  await p.goto("library/?album=como");
  const tiles = p.locator(".mediaBtn");
  const move = async (i: number) => {
    const { x, y, width, height } = (await tiles.nth(i).boundingBox())!;
    await p.mouse.move(x + width / 2, y + height / 2, { steps: 6 });
  };
  await expect(tiles).toHaveCount(5);
  await move(1);
  await p.mouse.down();
  await move(4);
  await expect(p.locator(".marked")).toHaveCount(4);
  await move(2);
  await p.mouse.up();
  await expect(p.locator(".marked")).toHaveCount(2);
  await expect(p.locator("dialog")).toHaveCount(0);
  await tiles.nth(4).click({ modifiers: ["Shift"] });
  await expect(p.locator(".marked")).toHaveCount(4);
  await p.keyboard.press("Control+a");
  await expect(p.locator(".marked")).toHaveCount(5);
  await p.locator(".personToggle").filter({ hasText: "Maya" }).click();
  await expect(p.locator(".marked")).toHaveCount(2);
  await expect(btn(p, "Move to Trash")).toHaveCount(0);
  const wait = p.waitForEvent("download");
  await btn(p, "Download selected").click();
  const files = unzipSync(fs.readFileSync(await (await wait).path()));
  expect(Object.keys(files)).toEqual(["001-como1.webp", "002-como3.webp"]);
  await btn(p, "Favorite selected").click();
  await expect(p.locator(".fav[aria-pressed=true]")).toHaveCount(2);
  await btn(p, "Clear filters").click();
  await btn(p, "Search and filter").click();
  await btn(p, "Favorites").click();
  await expect(tiles).toHaveCount(2);
  await p.getByLabel("Search files").fill("tomatoes");
  await expect(tiles).toHaveCount(1);
  await p.keyboard.press("Control+a");
  await expect(p.locator(".marked")).toHaveCount(0);
  await p.keyboard.press("Escape");
  await expect(tiles).toHaveCount(5);
  await btn(p, "Compact grid").click();
  await p.reload();
  await expect(btn(p, "Large thumbnails")).toBeVisible();
});

test("move by contributor, undo and recover originals grouped by album after reload", async ({
  page: p,
}) => {
  const errors: string[] = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto("library/");
  const first = await create(p, "Summer in Italy");
  await upload(p, "Alex", ["como0", "como1", "lake"]);
  await upload(p, "Maya", ["como2", "como3"]);
  await btn(p, "Open como2.webp").click();
  await btn(p, "Set as cover").click();
  await expect(p.getByText("Album cover updated")).toBeVisible();
  await btn(p, "Favorite").click();
  await expect(btn(p, "Favorite")).toHaveAttribute("aria-pressed", "true");
  await p.locator(".viewerCredit").click();
  await expect(p.locator(".tile")).toHaveCount(2);
  await btn(p, "Select results").click();
  await btn(p, "Move to Trash").click();
  await expect(p.locator(".reviewGrid button")).toHaveCount(2);
  await confirm(p, "Move to Trash");
  await expect(p.locator(".tile")).toHaveCount(3);
  await btn(p, "Undo").click();
  await expect(p.locator(".tile")).toHaveCount(5);
  await p.locator(".personToggle").filter({ hasText: "Maya" }).click();
  await p.keyboard.press("Control+a");
  await p.keyboard.press("Delete");
  await confirm(p, "Move to Trash");
  await expect(p.locator(".tile")).toHaveCount(3);
  const beach = await create(p, "Weekend away");
  await upload(p, "Noah", ["coast0", "coast1", "coast2"]);
  await btn(p, "Select").click();
  await btn(p, "Select all").click();
  await btn(p, "Move to Trash").click();
  await confirm(p, "Move to Trash");
  await p.getByRole("link", { name: "3 in Trash" }).click();
  await expect(p.locator(".inTrash .tile")).toHaveCount(3);
  await expect(btn(p, "Empty Trash")).toHaveCount(0);
  await p.getByRole("link", { name: "View all Trash" }).click();
  await expect(p.locator(".inTrash .tile")).toHaveCount(5);
  await p.reload();
  await expect(p.locator(".inTrash .tile")).toHaveCount(5);
  await expect(p.locator(".trashOrigin")).toHaveCount(2);
  await expect(p.locator(".trashOrigin").first()).toContainText("Weekend away");
  await btn(p, "Search and filter").click();
  await p.getByLabel("Search files").fill("Italy");
  await expect(p.locator(".tile")).toHaveCount(2);
  await btn(p, "Select results").click();
  await btn(p, "Restore selected").click();
  await expect(p.locator(".tile")).toHaveCount(0);
  await btn(p, "Reset filters").click();
  await expect(p.locator(".tile")).toHaveCount(3);
  await btn(p, "Restore coast1.webp").click();
  await expect(p.locator(".tile")).toHaveCount(2);
  await p.goto(first);
  await expect(p.locator(".tile")).toHaveCount(5);
  await expect(p.locator(".mediaBtn").first()).toHaveAttribute(
    "aria-label",
    "Open como2.webp",
  );
  await expect(p.locator(".fav[aria-pressed=true]")).toHaveCount(1);
  const file = p.waitForEvent("download");
  await btn(p, "Open como2.webp").click();
  await btn(p, "Download original").click();
  expect(
    fs
      .readFileSync(await (await file).path())
      .equals(fs.readFileSync("public/photos/como2.webp")),
  ).toBe(true);
  await p.goto(beach);
  await expect(p.locator(".tile")).toHaveCount(1);
  await btn(p, "Album options").click();
  await btn(p, "Delete album").click();
  await confirm(p, "Delete");
  await gotoTrash(p);
  await expect(p.locator(".removedBook")).toHaveCount(1);
  await btn(p, "Restore album").click();
  await expect(p.locator(".inTrash .tile")).toHaveCount(2);
  await btn(p, "Select group").click();
  await btn(p, "Delete forever").click();
  await p.locator(".reviewGrid button").first().click();
  await confirm(p, "Delete forever");
  await p.reload();
  await expect(p.locator(".tile")).toHaveCount(1);
  await btn(p, "Empty Trash").click();
  await confirm(p, "Delete forever");
  await expect(p.getByText("Trash is empty")).toBeVisible();
  await p.goto(beach);
  await expect(p.locator(".tile")).toHaveCount(1);
  expect(errors).toEqual([]);
});

test("guest selects for download, with no edit or trash rights", async ({
  page: p,
}) => {
  await p.goto("guest/?album=como&mode=view");
  await btn(p, "Select").click();
  await btn(p, "Select all").click();
  await expect(p.locator(".marked")).toHaveCount(5);
  await p.keyboard.press("Delete");
  await expect(p.locator("dialog")).toHaveCount(0);
  for (const name of ["Move to Trash", "Favorite selected", "Delete forever"])
    await expect(btn(p, name)).toHaveCount(0);
  await expect(btn(p, "Download selected")).toBeVisible();
});

test("combine contributors, narrow by day, trash and permanently remove one whole album", async ({
  page: p,
}) => {
  await p.goto("library/");
  await create(p, "Summer camp");
  await upload(p, "Ava", ["story0", "story1"]);
  await upload(p, "Lou", ["story2"]);
  await upload(p, "Jamie", ["story3"]);
  await upload(p, "Mary", ["coast0"]);
  await p.getByRole("button", { name: /^All contributors/ }).click();
  await p.getByLabel("Find a contributor").fill("Ava");
  await p.locator(".nameList button").first().click();
  await btn(p, "Done · 1").click();
  await expect(p.locator(".tile")).toHaveCount(2);
  await p.locator(".personToggle").filter({ hasText: "Mary" }).click();
  await expect(p.locator(".tile")).toHaveCount(3);
  await p.getByRole("link", { name: "Timeline", exact: true }).click();
  await btn(p, "Select day").first().click();
  await expect(p.locator(".tile.marked")).toHaveCount(5);
  await p.keyboard.press("Escape");
  await p.goBack();
  await btn(p, "Open coast0.webp").click();
  await btn(p, "Delete file").click();
  await btn(p, "Move to Trash").click();
  await expect(p.locator(".tile")).toHaveCount(4);
  await btn(p, "Album options").click();
  await btn(p, "Delete album").click();
  await confirm(p, "Delete");
  await gotoTrash(p);
  await p.locator(".removedBook .trashOrigin>button").click();
  await expect(p.locator(".removedBook figure")).toHaveCount(5);
  await p.getByLabel("Search deleted albums").fill("Lou");
  await expect(p.locator(".removedBook")).toHaveCount(1);
  await btn(p, "Delete forever").click();
  await confirm(p, "Delete forever");
  await p.reload();
  await expect(p.getByText("Trash is empty")).toBeVisible();
  const counts = await p.evaluate(async () => {
    const request = indexedDB.open("onealbum-v1");
    const db = await new Promise<IDBDatabase>(
      (resolve) => (request.onsuccess = () => resolve(request.result)),
    );
    const sizes = await Promise.all(
      ["media", "albums", "files", "likes"].map(
        (name) =>
          new Promise<number>((resolve) => {
            const count = db.transaction(name).objectStore(name).count();
            count.onsuccess = () => resolve(count.result);
          }),
      ),
    );
    db.close();
    return sizes;
  });
  expect(counts).toEqual([0, 0, 0, 0]);
});
test.describe("touch selection", () => {
  test.use({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 390, height: 844 },
  });
  test("hold, sweep, and scroll without opening a viewer", async ({
    page: p,
  }) => {
    await p.goto("library/?album=como");
    await expect(p.locator(".tile")).toHaveCount(5);
    const { dispatch: gesture, native } = await gestures(p);
    const rect = (await p.locator(".mediaBtn").first().boundingBox())!;
    const x = rect.x + rect.width / 2,
      y = rect.y + rect.height / 2;
    await gesture("touchStart", x, y);
    await p.waitForTimeout(460);
    await expect(p.locator(".marked")).toHaveCount(1);
    for (let i = 1; i <= 6; i++) await gesture("touchMove", x + i * 30, y);
    await expect(p.locator(".marked")).toHaveCount(2);
    await gesture("touchEnd");
    await expect(p.locator("dialog")).toHaveCount(0);
    await btn(p, "Exit selection").tap();
    await gesture("touchStart", x, y);
    for (let i = 1; i <= 6; i++)
      expect(await gesture("touchMove", x, y - i * 30)).toBe(true);
    await gesture("touchEnd");
    // Mobile WebKit has no wheel protocol. Above, every vertical move must
    // have been left uncancelled. Check the resulting scrolled layout too.
    if (!native) await p.evaluate(() => scrollBy(0, 180));
    await expect
      .poll(() => p.evaluate(() => window.scrollY))
      .toBeGreaterThan(0);
    await expect(p.locator(".marked")).toHaveCount(0);
  });
});
