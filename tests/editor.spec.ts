import { test, expect } from "@playwright/test";

test("design a cover, reopen the original, group it and personalize the library", async ({
  page: p,
}) => {
  const errors: string[] = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const btn = (name: string) => p.getByRole("button", { name, exact: true });
  const link = (name: string) => p.getByRole("link", { name, exact: true });
  await p.goto("library/");
  await btn("New album").click();
  await btn("Create album").click();
  await expect(p.locator(".editor").getByRole("alert")).toContainText(
    "Give your album a name",
  );
  await p.getByLabel("Album name").fill("Sea days");
  await btn("Pine").click();
  await btn("Change cover photo").click();
  await p
    .locator("dialog input[type=file]")
    .setInputFiles("public/photos/coast0.webp");
  await expect(p.locator(".turntable img")).toHaveAttribute("src", /^blob:/);
  await btn("Details").click();
  await p.locator("input[name=place]").fill("Capri");
  await p.locator("select[name=type]").selectOption("Trip");
  await btn("Done").click();
  await btn("Create album").click();
  await expect(btn("Open coast0.webp")).toBeVisible();
  await p.reload();
  await expect(p.locator(".meta")).toContainText("Capri");
  await btn("Edit cover").click();
  await expect(btn("Pine")).toHaveAttribute("aria-pressed", "true");
  await btn("Cover photo").click();
  await p
    .locator("dialog input[type=file]")
    .setInputFiles("public/photos/coast0.webp");
  await expect(p.locator(".detailSheet")).toHaveCount(0);
  await btn("Save changes").click();
  await expect(p.locator(".editor")).toHaveCount(0);
  await expect(p.locator(".tile")).toHaveCount(1);
  await link("Circles").click();
  await btn("New circle").click();
  await p.getByLabel("Circle name").fill("Best friends");
  await btn("Lilac").click();
  await btn("Choose albums").click();
  await p.locator(".pickAlbums button").click();
  await btn("Done").click();
  await expect(p.locator(".microBooks img")).toHaveAttribute("src", /^blob:/);
  await btn("Create circle").click();
  await expect(p.locator(".circleShelf")).toContainText("1 album");
  await p.reload();
  await link("Best friends").click();
  await expect(link("Sea days")).toBeVisible();
  await link("Settings").click();
  await btn("Edit display name").click();
  await p.getByRole("textbox", { name: "Display name" }).fill("Lea V");
  await btn("Save display name").click();
  await btn("Dark").click();
  await p.reload();
  await expect(btn("Dark")).toHaveAttribute("aria-pressed", "true");
  await expect(btn("Edit display name")).toContainText("LV");
  expect(errors).toEqual([]);
});
