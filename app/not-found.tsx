import { Header, Footer } from "@/components/ui";
import Link from "next/link";
import { name } from "@/components/seo";
export const metadata = {
  title: { absolute: "Page not found · " + name },
  description: "Return to AlbumDays to open your albums or create a new one.",
};
export default function NotFound() {
  return (
    <>
      <Header />
      <main className="reading">
        <h1>Page not found</h1>
        <p>Check the address or head back to your albums.</p>
        <Link href="/library/" className="pill solid mt-8">
          My albums
        </Link>
      </main>
      <Footer />
    </>
  );
}
