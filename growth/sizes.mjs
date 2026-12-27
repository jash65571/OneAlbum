// High density crops for the small filmstrip only. The larger gallery files stay untouched.
import fs from "node:fs";
import sharp from "sharp";
import guides from "./guides.json" with { type: "json" };
import plan from "./campaign.json" with { type: "json" };
const output = "public/field/sizes/";
fs.mkdirSync(output, { recursive: true });
for (const name of fs
  .readdirSync("public/photos")
  .filter((n) => /^(?:(?:coast|como|vows)[0-3]|lake)\.webp$/.test(n))) {
  await sharp("public/photos/" + name)
    .resize(288, 400, { fit: "cover", withoutEnlargement: true })
    .webp({ quality: 90, effort: 6, smartSubsample: true })
    .toFile(output + name);
}
for (const n of new Set(guides.map((g) => g.photo))) {
  await sharp("public/photos/" + n + ".webp")
    .resize(619, 375, { fit: "cover", withoutEnlargement: true })
    .webp({ quality: 87, effort: 6, smartSubsample: true })
    .toFile(output + "card-" + n + ".webp");
}
await sharp("public/photos/supper.webp")
  .resize(920)
  .webp({ quality: 92, effort: 6, smartSubsample: true })
  .toFile(output + "supper.webp");
for (const p of plan.posts.filter((p) => p.format === "reel")) {
  const n = String(p.day).padStart(2, "0");
  const shot = ".growth/scenes/" + n + "-0.png";
  if (!fs.existsSync(shot) && fs.existsSync(output + n + ".webp")) continue;
  if (!fs.existsSync(shot))
    throw Error(
      "Capture approved studio frames before generating a new poster",
    );
  await sharp(shot)
    .resize(640, undefined, { withoutEnlargement: true })
    .webp({ quality: 91, effort: 6, smartSubsample: true })
    .toFile(output + n + ".webp");
}
