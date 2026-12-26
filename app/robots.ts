import { site, base } from "@/components/data";
export const dynamic = "force-static";
export default function robots() {
  return {
    rules: {
      userAgent: "*",
      allow: base + "/",
      disallow: [base + "/guest/", base + "/library/"],
    },
    sitemap: site + "/sitemap.xml",
  };
}
