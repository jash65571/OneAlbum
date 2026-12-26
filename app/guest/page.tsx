import { Suspense } from "react";
import { Guest } from "@/components/share";
export const metadata = {
  title: "Guest album",
  robots: { index: false, follow: false },
  alternates: { canonical: null },
};
export default function Page() {
  return (
    <Suspense fallback={<p>Opening album…</p>}>
      <Guest />
    </Suspense>
  );
}
