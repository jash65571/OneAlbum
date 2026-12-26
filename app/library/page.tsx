import { Suspense } from "react";
import Studio from "@/components/studio";
export const metadata = {
  title: "My albums",
  robots: { index: false, follow: false },
  alternates: { canonical: null },
};
export default function Page() {
  return (
    <Suspense fallback={<p>Opening library…</p>}>
      <Studio />
    </Suspense>
  );
}
