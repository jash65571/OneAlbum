import { site } from "@/components/data";
import { brandLogo, preview } from "@/components/seo";
import pages from "@/growth/pages.json";
export const dynamic = "force-static";
export default function sitemap() {
  return pages.map((path) => ({
    url: site + "/" + (path ? path + "/" : ""),
    images:
      path === "brand-kit"
        ? [brandLogo, preview().url, preview(true).url]
        : path.startsWith("guides/")
          ? [site + "/field/" + path.slice(7) + ".jpg"]
          : [preview().url],
  }));
}
