import { site } from "@/components/data";
export const dynamic = "force-static";
export default function robots() {
  return {
    rules: { userAgent: "*", disallow: ["/api/"] },
    sitemap: site + "/sitemap.xml",
  };
}
