import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { zipSync } from "fflate";
import { kitPath } from "@/components/data";

export const dynamic = "force-static";

// Package the same originals we serve, once at build time.
export function GET() {
  const root = join(process.cwd(), "public", kitPath);
  const files: Record<string, Uint8Array> = {};
  for (const entry of readdirSync(root, {
    recursive: true,
    withFileTypes: true,
  })) {
    if (!entry.isFile() || !/\.(png|svg|ico|md)$/.test(entry.name)) continue;
    const path = join(entry.parentPath, entry.name);
    files[
      "AlbumDays-Ultra-HD/" + path.slice(root.length + 1).replaceAll("\\", "/")
    ] = readFileSync(path);
  }
  return new Response(new Uint8Array(zipSync(files, { level: 6 })), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": 'attachment; filename="AlbumDays.zip"',
    },
  });
}
