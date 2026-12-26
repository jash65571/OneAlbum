import { site } from "@/components/data";
export const dynamic = "force-static";
export default function sitemap() {
  return [
    "",
    "features/",
    "use-cases/",
    "pricing/",
    "help/",
    "privacy/",
    "terms/",
  ].map((path) => ({
    url: site + "/" + path,
  }));
}
