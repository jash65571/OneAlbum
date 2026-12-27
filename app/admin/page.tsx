import { Header } from "@/components/ui";
import { Operations } from "@/components/operations";
import { meta } from "@/components/seo";
export const metadata = meta("Operations", "Restricted staff access.", "admin");
export default function Page() {
  return (
    <>
      <Header />
      <main className="reading operations">
        <h1>Operations</h1>
        <Operations />
      </main>
    </>
  );
}
