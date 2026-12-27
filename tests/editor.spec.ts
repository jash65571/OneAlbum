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
  await expect(p.getByRole("link", { name: /^Sea days/ })).toBeVisible();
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
test("live color picker, keyboard and two-stop covers persist without changing existing presets", async ({
  page: p,
}) => {
  const btn = (name: string) => p.getByRole("button", { name, exact: true });
  const input = p.getByRole("textbox", { name: "Hex color" });
  const cover = p.locator(".turntable .binding");
  await p.goto("library/");
  await btn("New album").click();
  await p.getByLabel("Album name").fill("Dawn");
  await expect(btn("Ultramarine")).toHaveAttribute("aria-pressed", "true");
  await btn("More colors").click();
  await p.locator(".mixPlane").click({ position: { x: 35, y: 36 } });
  await expect(input).not.toHaveValue("#2847A2");
  await p.getByRole("slider", { name: "Hue" }).press("Home");
  await expect(p.getByRole("slider", { name: "Hue" })).toHaveValue("0");
  await btn("Shuffle colors").click();
  await btn("Reset").click();
  await expect(input).toHaveValue("#2847A2");
  await input.fill("#fc9c65");
  await btn("Gradient").click();
  await input.fill("372465");
  await btn("Swap colors").click();
  await btn("Top color").click();
  await expect(input).toHaveValue("#372465");
  await btn("Swap colors").click();
  await btn("Done").click();
  await expect(cover).toHaveAttribute("style", /#fc9c65.*#372465/i);
  await btn("Create album").click();
  await btn("Edit cover").waitFor();
  await p.reload();
  await btn("Edit cover").click();
  await btn("More colors").click();
  await expect(input).toHaveValue("#FC9C65");
  await btn("Bottom color").click();
  await expect(input).toHaveValue("#372465");
  await btn("Solid").click();
  await input.fill("#fff");
  await input.press("Enter");
  await expect(input).toHaveValue("#FFFFFF");
  await p.keyboard.press("Escape");
  await expect(p.locator(".colorSheet")).toHaveCount(0);
  await expect(cover).toHaveAttribute("style", /#fc9c65.*#372465/i);
  await btn("Cancel").click();
  await btn("New album").click();
  await p.getByLabel("Album name").fill("Morning");
  await btn("Create album").click();
  await p.getByRole("heading", { name: "Morning" }).waitFor();
  await btn("New album").click();
  await expect(btn("Poppy")).toHaveAttribute("aria-pressed", "true");
});
test("search previews the colored books and opens matching albums with keyboard or pointer", async ({
  page: p,
}) => {
  const search = p.getByRole("combobox", {
    name: "Find albums, circles and actions",
  });
  const btn = (name: string) => p.getByRole("button", { name, exact: true });
  const preview = p.locator(".proof .binding");
  await p.goto("library/?view=samples");
  await btn("Quick search").click();
  await expect(search).toBeFocused();
  await expect(preview).toHaveAttribute("style", /#205748/i);
  await search.press("ArrowDown");
  await expect(preview).toHaveAttribute("style", /#ab3725/i);
  await search.fill("beach");
  await expect(p.getByRole("option")).toHaveCount(1);
  await expect(preview).toHaveAttribute("style", /#2847a2/i);
  await expect(preview.locator("img")).toHaveAttribute("src", /coast0.webp/);
  await p.getByRole("button", { name: /^Open Beach days/ }).click();
  await expect(p.getByRole("heading", { name: "Beach days" })).toBeVisible();
  await expect(p.locator(".editBook .binding")).toHaveAttribute(
    "style",
    /#2847a2/i,
  );
  await p.keyboard.press("Control+k");
  await search.fill("not an album");
  await expect(p.getByText("No matches")).toBeVisible();
  await btn("Clear search").click();
  await search.fill("Tuscany");
  await search.press("Enter");
  await expect(p.getByRole("heading", { name: "Mia & Luca" })).toBeVisible();
  await btn("Quick search").click();
  await search.fill("create");
  await search.press("Enter");
  await expect(p.getByLabel("Album name")).toBeVisible();
});
