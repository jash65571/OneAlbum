import { readFileSync } from "node:fs";
import { join } from "node:path";
import { kitPath } from "@/components/data";

// Read only the outline geometry from the local masters at build time. The
// page, the print layout and the download all use these same vector paths.
function outline(part: "mark" | "wordmark") {
  const svg = readFileSync(
    join(
      process.cwd(),
      "public",
      kitPath,
      "svg",
      "albumdays-" + part + "-currentColor.svg",
    ),
    "utf8",
  );
  const paths = Array.from(svg.matchAll(/<path d="([^"]+)"/g), (m) => m[1]);
  const transform = svg.match(/<g [^>]*transform="([^"]+)"/)?.[1];
  const stroke = svg.match(/stroke-width="([^"]+)"/)?.[1];
  if (
    !transform ||
    paths.length !== (part === "mark" ? 3 : 1) ||
    (part === "wordmark" && !stroke)
  ) {
    throw new Error("Check AlbumDays " + part + " SVG geometry");
  }
  return (
    <g
      id={"albumdays-" + part}
      transform={transform}
      fill="currentColor"
      stroke={stroke ? "currentColor" : undefined}
      strokeWidth={stroke}
      strokeLinejoin={stroke ? "round" : undefined}
    >
      {paths.map((d, i) => (
        <path key={i} d={d} />
      ))}
    </g>
  );
}

export function Artwork() {
  return (
    <svg
      className="brandArtwork"
      aria-hidden="true"
      focusable="false"
      width="0"
      height="0"
    >
      <defs>
        {outline("mark")}
        {outline("wordmark")}
      </defs>
    </svg>
  );
}
