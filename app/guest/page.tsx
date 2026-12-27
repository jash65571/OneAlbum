import { Suspense } from "react";
import { Opening } from "@/components/brand";
import { Guest } from "@/components/share";
import { meta } from "@/components/seo";
export const metadata = meta(
  "Guest album",
  "You’re invited to an AlbumDays album. Open the invitation to join in.",
  "guest",
);
export default function Page() {
  return (
    <Suspense fallback={<Opening label="Opening album…" />}>
      <Guest />
    </Suspense>
  );
}
