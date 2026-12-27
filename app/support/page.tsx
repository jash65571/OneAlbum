import { Header, Footer } from "@/components/ui";
import { Support } from "@/components/cases";
import { meta } from "@/components/seo";
import { cloud, upgradeOrigin, base } from "@/components/data";
export const metadata = meta(
  "Support",
  "Get help with your library, report abuse or make a privacy request.",
  "support",
);
export default function Page() {
  return (
    <>
      <Header />
      <main className="reading servicePage">
        <h1>Support</h1>
        <p>Ask for help, report a concern or follow up on a request.</p>
        {cloud ? (
          <Support />
        ) : (
          <a
            className="pill outline"
            href={
              (upgradeOrigin || "https://albumdays.jash65571.workers.dev") +
              base +
              "/support/"
            }
          >
            Open cloud support
          </a>
        )}
      </main>
      <Footer />
    </>
  );
}
