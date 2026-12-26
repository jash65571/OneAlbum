import { test, expect, type Page } from "@playwright/test";

const button = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });

async function makeAlbum(p: Page) {
  await p.goto("library/");
  await button(p, "New album").click();
  await p.getByLabel("Album name").fill("A weekend away");
  await button(p, "Create album").click();
  await expect(button(p, "Manage uploads")).toBeVisible();
}

async function upload(p: Page, name: string, files: string[], guest = false) {
  await button(p, guest ? "Add photos & videos" : "Add files").click();
  if (guest)
    await expect(p.locator(".importScene img[src^=blob]")).toHaveCount(0);
  await p.getByLabel("Your name").fill(name);
  await p
    .locator(".importSheet input[type=file]")
    .setInputFiles(files.map((id) => "public/photos/" + id + ".webp"));
  await button(p, "Add to album").click();
  await expect(p.getByText("All files added")).toBeVisible();
  await button(p, "Done").click();
}

async function invite(p: Page) {
  await button(p, "Share").click();
  const href = await p
    .getByRole("link", { name: "Open guest page" })
    .getAttribute("href");
  await p.keyboard.press("Escape");
  const guest = await p.context().newPage();
  await guest.goto(new URL(href!, p.url()).href);
  await expect(button(guest, "Manage uploads")).toHaveCount(0);
  await expect(button(guest, "Album options")).toHaveCount(0);
  return guest;
}

test("owner can pause an open invitation, continue uploading and resume after reload", async ({
  page: p,
}) => {
  await makeAlbum(p);
  const guest = await invite(p);
  await button(guest, "Add photos & videos").click();
  await guest
    .locator(".importSheet input[type=file]")
    .setInputFiles("public/photos/story2.webp");
  await button(p, "Album options").click();
  await p
    .locator(".optionsSheet")
    .getByRole("button", { name: "Manage uploads" })
    .click();
  await p.getByRole("switch", { name: "Guest uploads" }).click();
  await expect(guest.getByText(/Guest uploads are paused/)).toBeVisible();
  await expect(button(guest, "Add to album")).toHaveCount(0);
  await p.reload();
  await upload(p, "Host", ["lake"]);
  await guest.reload();
  await expect(button(guest, "Add photos & videos")).toHaveCount(0);
  await button(p, "Manage uploads").click();
  await expect(p.getByRole("switch")).not.toBeChecked();
  await p.getByRole("switch").click();
  await expect(button(guest, "Add photos & videos")).toBeVisible();
  await upload(guest, "Maya", ["como0", "como1"], true);
  await expect(p.locator(".ownerRows")).toContainText("Maya");
  await guest.close();
});

test("owner can review and undo a contributor batch without removing another uploader's files", async ({
  page: p,
}) => {
  await makeAlbum(p);
  await upload(p, "Maya", ["lake"]);
  const guest = await invite(p);
  await upload(guest, "Maya", ["como0", "como1"], true);
  await upload(guest, "Alex", ["coast0"], true);
  await expect(p.locator(".tile")).toHaveCount(4);
  await button(p, "Manage uploads").click();
  const sheet = p.locator(".ownerSheet");
  await expect(sheet.locator(".ownerRow")).toHaveCount(3);
  const maya = p.getByRole("checkbox", {
    name: "Select uploads by Maya · Guest link",
  });
  await maya.click();
  await button(p, "Show uploads by Maya · Guest link").click();
  await button(p, "Select como0.webp").click();
  await expect(maya).toHaveAttribute("aria-checked", "mixed");
  await sheet.getByRole("button", { name: "Move to Trash" }).click();
  await expect(p.locator(".reviewGrid button")).toHaveCount(1);
  await button(p, "Cancel").click();
  await maya.click();
  await sheet.getByRole("button", { name: "Move to Trash" }).click();
  await expect(p.locator(".reviewGrid button")).toHaveCount(2);
  await upload(guest, "Maya", ["como2"], true);
  await expect(p.locator(".tile")).toHaveCount(5);
  await expect(p.locator(".reviewGrid button")).toHaveCount(2);
  await p
    .locator(".reviewPicks")
    .getByRole("button", { name: "Move to Trash" })
    .click();
  await expect(p.locator(".tile")).toHaveCount(3);
  for (const f of ["lake", "coast0", "como2"])
    await expect(button(p, "Open " + f + ".webp")).toBeVisible();
  await button(p, "Undo").click();
  await expect(p.locator(".tile")).toHaveCount(5);
  await guest.close();
});

test.describe("motion on phones", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    reducedMotion: "no-preference",
  });
  test("touch gestures navigate photos, and the owner panel fits narrow screens", async ({
    page: p,
  }) => {
    await makeAlbum(p);
    await upload(p, "Long name ".repeat(6), ["lake", "como1"]);
    await button(p, "Manage uploads").tap();
    await p.getByRole("checkbox").tap();
    await p.locator(".ownerRow [aria-expanded]").tap();
    for (const width of [390, 320, 768]) {
      await p.setViewportSize({ width, height: 730 });
      expect(
        await p
          .locator(".ownerSheet")
          .evaluate((s) => s.scrollWidth - s.clientWidth),
      ).toBeLessThanOrEqual(1);
    }
    await p.setViewportSize({ width: 390, height: 844 });
    await button(p, "Close").tap();
    await p.locator(".mediaBtn").first().tap();
    await expect(p.locator(".viewer h2")).toHaveText("1 / 2");
    const session = await p.context().newCDPSession(p);
    const gesture = (
      type: "touchStart" | "touchMove" | "touchEnd",
      x: number,
      y: number,
    ) =>
      session.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: type === "touchEnd" ? [] : [{ x, y }],
      });
    await gesture("touchStart", 305, 332);
    await gesture("touchMove", 215, 337);
    await expect(p.locator(".full")).toHaveClass(/tracking/);
    await gesture("touchEnd", 0, 0);
    await expect(p.locator(".viewer h2")).toHaveText("2 / 2");
    await expect(p.locator(".full")).not.toHaveClass(/tracking/);
    await gesture("touchStart", 100, 330);
    await gesture("touchMove", 170, 500);
    await gesture("touchEnd", 0, 0);
    await expect(p.locator(".viewer h2")).toHaveText("2 / 2");
    await gesture("touchStart", 285, 320);
    for (let x = 270; x >= 90; x -= 20) await gesture("touchMove", x, 320);
    await gesture("touchEnd", 0, 0);
    await expect(p.locator(".viewer h2")).toHaveText("1 / 2");
    await button(p, "Close").tap();
    await expect(p.locator(".viewer")).toHaveCount(0);
    await button(p, "Add files").tap();
    await expect(button(p, "Choose files")).toBeVisible();
  });
});
