import { site } from "@/components/data";
import { brandLogo, preview } from "@/components/seo";
import { lessons } from "@/components/lessons";
import pages from "@/growth/pages.json";
export const dynamic = "force-static";
const xml = (s: string) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
export default function sitemap() {
  return pages.map((path) => {
    const video = lessons.find((v) => path === "watch/" + v.slug);
    return {
      url: site + "/" + (path ? path + "/" : ""),
      images: video
        ? [video.image]
        : path === "brand-kit"
          ? [brandLogo, preview().url, preview(true).url]
          : path.startsWith("guides/")
            ? [site + "/field/" + path.slice(7) + ".jpg"]
            : [preview().url],
      ...(video
        ? {
            videos: [
              {
                title: xml(video.name),
                description: xml(video.text),
                thumbnail_loc: video.image,
                content_loc: video.mp4,
                duration: 12,
                publication_date: video.uploadDate,
              },
            ],
          }
        : {}),
    };
  });
}
