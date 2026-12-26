import { site } from "@/components/data";
import { brandLogo, preview } from "@/components/seo";
export const dynamic = "force-static";
export default function sitemap() {
  return [
    "",
    "features/",
    "use-cases/",
    "pricing/",
    "brand-kit/",
    "help/",
    "privacy/",
    "terms/",
  ].map((path) => ({
    url: site + "/" + path,
    images:
      path === "brand-kit/"
        ? [brandLogo, preview().url, preview(true).url]
        : [preview().url],
  }));
}
