import { test, expect, type Page } from "@playwright/test";
const button = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
async function fits(p: Page) {
  const sheet = p.locator(".folio").last();
  await expect(sheet).toBeVisible();
  expect(
    await sheet.evaluate((d) => d.scrollWidth - d.clientWidth),
  ).toBeLessThanOrEqual(1);
}
test("a dropped file can be reviewed, removed and replaced in the album uploader", async ({
  page: p,
}) => {
  await p.goto("library/?album=como");
  await button(p, "Add files").click();
  const sheet = p.getByRole("dialog", { name: "Add photos & videos" });
  await expect(sheet.locator(".importBook")).toContainText("Summer in Como");
  await expect(
    sheet.getByRole("button", { name: "Choose files" }),
  ).toBeEnabled();
  await expect(button(p, "Add to album")).toHaveCount(0);
  const transfer = await p.evaluateHandle(() => {
    const d = new DataTransfer();
    d.items.add(new File(["bad"], "unsupported.txt", { type: "text/plain" }));
    return d;
  });
  await sheet.dispatchEvent("dragover", { dataTransfer: transfer });
  await expect(sheet).toHaveClass(/dragging/);
  await sheet.dispatchEvent("drop", { dataTransfer: transfer });
  await expect(sheet).not.toHaveClass(/dragging/);
  await expect(p.locator(".queueFile")).toHaveText(/unsupported.txt/);
  await button(p, "Remove from queue").click();
  const chooser = p.waitForEvent("filechooser");
  await button(p, "Choose files").click();
  await (
    await chooser
  ).setFiles(["public/photos/coast3.webp", "public/photos/coast1.webp"]);
  await expect(p.locator(".queueThumb img")).toHaveCount(2);
  await button(p, "Remove from queue").last().click();
  await p.getByLabel("Your name").fill("Mira");
  await button(p, "Add to album").click();
  await expect(p.getByRole("dialog", { name: "Added 1 of 1" })).toBeVisible();
  await button(p, "Done").click();
  await expect(p.locator(".tile")).toHaveCount(6);
  await button(p, "Open coast3.webp").click();
  await expect(p.locator(".viewerCredit")).toHaveText("Mira");
  await button(p, "Delete file").click();
  await expect(p.locator(".decisionSheet .singlePrint img")).toBeVisible();
  await p.keyboard.press("Escape");
  await expect(p.locator(".decisionSheet")).toHaveCount(0);
  await expect(p.locator(".viewer")).toBeVisible();
});
test("mobile album actions and long-name queues fit on a narrow screen", async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 320, height: 625 });
  await p.goto("library/");
  await button(p, "New album").click();
  await p.getByLabel("Album name").fill("LongBookName".repeat(6));
  await button(p, "Create album").click();
  await button(p, "Album options").click();
  await fits(p);
  await p
    .locator(".optionsSheet")
    .getByRole("button", { name: "Add files" })
    .click();
  await fits(p);
  await expect(p.locator(".starterPrint")).toHaveCount(2);
  await p
    .locator(".importSheet input[type=file]")
    .setInputFiles({
      name: "photo".repeat(38) + ".webp",
      buffer: Buffer.from("invalid"),
      mimeType: "image/webp",
    });
  await fits(p);
  await button(p, "Add to album").click();
  await expect(p.getByText("Cannot open file in this browser")).toBeVisible();
  await button(p, "Done").click();
  await button(p, "Album options").click();
  await button(p, "Delete album").click();
  await fits(p);
  await button(p, "Cancel").click();
  await expect(p.locator(".collection")).toBeVisible();
});
