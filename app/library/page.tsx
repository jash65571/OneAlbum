import { Suspense } from "react";
import Studio from "@/components/studio";
import { meta } from "@/components/seo";
export const metadata = meta(
  "My albums",
  "Browse your photo and video albums in AlbumDays.",
  "library",
);
export default function Page() {
  return (
    <Suspense fallback={<p>Opening library…</p>}>
      <Studio />
    </Suspense>
  );
}
