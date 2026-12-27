import {
  readFileSync,
  readdirSync,
  copyFileSync,
  writeFileSync,
} from "node:fs";
import { join, sep } from "node:path";
// Windows can split a static segment payload into subdirectories.
// GitHub Pages needs the dotted path requested by the Next client.
for (const path of readdirSync("out", { recursive: true })) {
  if (!path.endsWith(".txt")) continue;
  const parts = path.split(sep);
  const start = parts.findIndex((name) => name.startsWith("__next."));
  if (start !== -1 && start < parts.length - 1) {
    const dest = join(
      "out",
      ...parts.slice(0, start),
      parts.slice(start).join("."),
    );
    copyFileSync(join("out", path), dest);
  }
}
writeFileSync("out/.nojekyll", "");
// The static exporter shares one root layout. Also label the document for
// readers which inspect it before React starts. Section languages stay explicit.
for (const g of JSON.parse(readFileSync("growth/guides.json", "utf8"))) {
  if (g.lang === "en") continue;
  if (!["es", "fr","de","pt"].includes(g.lang)) throw Error("Unsupported language");
  const file = join("out", "guides", g.slug, "index.html");
  writeFileSync(
    file,
    readFileSync(file, "utf8").replace(
      '<html lang="en"',
      '<html lang="' + g.lang + '"',
    ),
  );
}
// Preserve the original icon URL for bookmarks and supply an ICO fallback.
const icons = "public/brand/AlbumDays-Ultra-HD/favicon/";
copyFileSync(icons + "favicon-adaptive.svg", "out/mark.svg");
copyFileSync(icons + "light-theme/favicon.ico", "out/favicon.ico");
