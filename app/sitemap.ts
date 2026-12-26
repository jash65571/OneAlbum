import { site } from "@/components/data";
export const dynamic = "force-static";
export default function sitemap() {
  return ["", "help/", "privacy/", "terms/"].map((path) => ({
    url: site + "/" + path,
  }));
}
