import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";
import sharp from "sharp";
import jsQR from "jsqr";
import axe from "axe-core";
import guides from "../growth/guides.json";
test("sign never opens a destination and the exported code preserves the whole invitation", async ({
  page,
}) => {
  const requests: string[] = [];
  page.on("request", (r) => requests.push(r.url() + r.postData()));
  await page.goto("guides/photo-qr-sign/");
  const box = page.getByLabel("Guest link"),
    save = page.getByRole("button", { name: "Save PNG" });
  await expect(save).toBeDisabled();
  await expect(box).toBeEditable();
  await box.fill("javascript:void(0)");
  await expect(save).toBeDisabled();
  await box.fill("https://a:b@invalid.test/");
  await expect(save).toBeDisabled();
  const value =
    "https://example.org/OneAlbum/guest/?id=testing-only&mode=upload#local-only-" +
    "abcd".repeat(70);
  await box.fill(value);
  await page.getByRole("combobox", { name: "Paper" }).selectOption("night");
  const dl = page.waitForEvent("download");
  await save.click();
  const file = await (await dl).path();
  const { data, info } = await sharp(file)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  expect([info.width, info.height]).toEqual([1500, 2100]);
  expect(jsQR(new Uint8ClampedArray(data), info.width, info.height)?.data).toBe(
    value,
  );
  expect(
    requests.some((s) => s.includes("local-only") || s.includes("example.org")),
  ).toBeFalsy();
});
test("guest sizes, prompts, referral and private URL isolation", async ({
  page,
  context,
  browserName,
}) => {
  // Exercise the actual clipboard where automation can grant permission,
  // and the selectable fallback where it cannot.
  if (browserName === "chromium")
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  else
    await context.addInitScript(() =>
      Object.defineProperty(navigator, "clipboard", { value: undefined }),
    );
  const copied = async () =>
    browserName === "chromium"
      ? page.evaluate(() => navigator.clipboard.readText())
      : page.getByLabel("Copy manually").inputValue({ timeout: 1500 });
  await page.goto("guides/event-photo-storage/");
  await expect(page.locator("output")).toContainText("640 MB");
  await expect(
    page.getByRole("spinbutton", { name: "Guests", exact: true }),
  ).toBeEditable();
  await page
    .getByRole("spinbutton", { name: "Guests", exact: true })
    .fill("80");
  await expect(page.locator("output")).toContainText("120 MB over");
  await page.getByLabel("Use your own photo sizes").setInputFiles([
    {
      name: "local.jpg",
      mimeType: "image/jpeg",
      buffer: Buffer.alloc(1500000),
    },
  ]);
  await expect(page.getByLabel("MB per photo")).toHaveValue("1.5");
  await page.goto("guides/guest-photo-wording/");
  await expect(page.getByLabel("Occasion")).toBeEditable();
  await page.getByLabel("Occasion").fill("a family party");
  await page.getByRole("button", { name: "Copy text" }).click();
  await expect.poll(copied).toContain("a family party");
  await page.goto("guides/partners/?via=creator&secret=do-not-share#private");
  await expect(page.getByRole("combobox", { name: "Your role" })).toBeEnabled();
  await page.getByRole("combobox", { name: "Your role" }).selectOption("venue");
  await page.getByText("Copy public kit link").click();
  await expect.poll(copied).toMatch(/\/guides\/event-printables\/\?via=venue$/);
});
test("public field notes, keyboard navigation, access and fit", async ({
  page,
}) => {
  test.setTimeout(210000);
  const fails: string[] = [];
  for (const [i, guide] of [{ slug: "" }, ...guides].entries()) {
    await page.goto("guides/" + (guide.slug ? guide.slug + "/" : ""));

    await page.evaluate(axe.source);
    const audit = await page.evaluate(async () =>
      (
        await (window as unknown as { axe: typeof axe }).axe.run()
      ).violations.map((v) => [v.id, v.nodes[0].target]),
    );
    if (audit.length) fails.push(guide.slug + " " + JSON.stringify(audit));
    await expect(page.locator("h1")).toHaveCount(1);
    for (const width of [320, 390, 768, 885, 1366]) {
      await page.setViewportSize({ width, height: 800 });
      if (await page.evaluate(() => document.body.scrollWidth > innerWidth + 1))
        fails.push(guide.slug + " width " + width);
      if (
        process.env.ALBUMDAYS_CAPTURE &&
        [0, 1, 2, 3].includes(i) &&
        [390, 1366].includes(width)
      )
        await page.screenshot({
          path:
            process.env.ALBUMDAYS_CAPTURE +
            "/guide-" +
            i +
            "-" +
            width +
            ".jpg",
          quality: 70,
        });
    }
  }
  expect(fails).toEqual([]);
});

test("calendar prompts use event-relative dates locally", async ({ page }) => {
  await page.goto("guides/event-printables/");
  await page.locator("fieldset:enabled").waitFor();
  await page.getByLabel("Event date").fill("2028-03-02");
  const action = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save calendar file" }).click();
  const f = readFileSync(await (await action).path(), "utf8");
  expect(f.match(/BEGIN:VEVENT/g)).toHaveLength(3);
  for (const d of ["20280228", "20280303", "20280309"])
    expect(f).toContain("DTSTART;VALUE=DATE:" + d);
  expect(f).not.toMatch(/mailto:|http|ORGANIZER|ATTENDEE/i);
});
