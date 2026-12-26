import { readdirSync, copyFileSync, writeFileSync } from "node:fs";
import { join, dirname, basename } from "node:path";
// Windows can split a static segment payload into subdirectories.
// GitHub Pages needs the dotted path requested by the Next client.
for (const path of readdirSync("out", { recursive: true })) {
  const parent = basename(dirname(path));
  if (parent.startsWith("__next.") && path.endsWith(".txt")) {
    copyFileSync(
      join("out", path),
      join("out", dirname(dirname(path)), parent + "." + basename(path)),
    );
  }
}
writeFileSync("out/.nojekyll", "");
// Preserve the original icon URL for bookmarks and supply an ICO fallback.
const icons = "public/brand/AlbumDays-Ultra-HD/favicon/";
copyFileSync(icons + "favicon-adaptive.svg", "out/mark.svg");
copyFileSync(icons + "light-theme/favicon.ico", "out/favicon.ico");
