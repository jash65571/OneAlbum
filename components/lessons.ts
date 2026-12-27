import plan from "../growth/campaign.json";
import { site } from "./data";
const titles: Record<string, string> = {
  "wedding-photo-qr-code": "Test a wedding photo QR code",
  "private-photo-sharing": "Separate uploads from a shared gallery",
  "download-event-photos": "Verify an album download",
  "event-photo-storage": "Estimate space for guest photos",
  "photo-qr-sign": "Make a printable photo sign",
  "event-photo-sharing": "Try a guest photo upload",
};
export const lessons = plan.posts
  .filter((p) => p.format === "reel")
  .map((p) => {
    const n = String(p.day).padStart(2, "0");
    return {
      ...p,
      n,
      name: titles[p.slug],
      image: site + "/field/sizes/" + n + ".webp",
      mp4: site + "/field/notes/" + n + ".mp4",
      uploadDate: "2026-12-27T18:17:38Z",
    };
  });
