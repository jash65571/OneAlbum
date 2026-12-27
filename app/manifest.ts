import type { MetadataRoute } from "next";
import { base, kit } from "@/components/data";
import { name, description } from "@/components/seo";

export const dynamic = "force-static";
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: base + "/",
    name,
    short_name: name,
    description,
    start_url: base + "/",
    scope: base + "/",
    display: "standalone",
    background_color: "#f7f7f5",
    icons: [
      ...[192, 512].map((width) => {
        const sizes = width + "x" + width;
        return {
          src: kit + "/favicon/light-theme/android-chrome-" + sizes + ".png",
          sizes,
          type: "image/png",
        };
      }),
      {
        src: kit + "/favicon/light-theme/app-icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "maskable",
      },
    ],
  };
}
