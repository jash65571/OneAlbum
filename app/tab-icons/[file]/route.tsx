import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { kitPath } from "@/components/data";
import { tabThemes } from "@/components/seo";

export const dynamic = "force-static";

export function generateStaticParams() {
  return tabThemes.map((tone) => ({ file: tone + ".png" }));
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ file: string }> },
) {
  const { file } = await params;
  const tone = tabThemes.find((value) => file === value + ".png");
  if (!tone) return new Response(null, { status: 404 });
  const path = join(
    process.cwd(),
    "public",
    kitPath,
    "favicon",
    tone + "-theme",
    "favicon-96x96.png",
  );
  const mark = readFileSync(path).toString("base64");
  // Some custom tab bars differ from the reported color scheme. The mark
  // always has its own contrasting surface, even on those backgrounds.
  return new ImageResponse(
    <div
      style={{
        display: "flex",
        backgroundColor: tone === "dark" ? "#111212" : "#f7f7f5",
        borderRadius: 25,
      }}
    >
      <img
        src={"data:image/png;base64," + mark}
        width={96}
        height={96}
        alt=""
      />
    </div>,
    { width: 96, height: 96 },
  );
}
