import { Hero } from "@/components/hero";
import { Demo } from "@/components/demo";
import { Story } from "@/components/story";
import { Footer, Create } from "@/components/ui";
import { questions, site } from "@/components/data";
import Link from "next/link";
import { Plus, ArrowUpRight } from "lucide-react";
export default function Home() {
  return (
    <>
      <main>
        <Hero />
        <Demo />
        <Story />
        <section className="faq section" id="faq">
          <div>
            <h2>
              Good to <em>know.</em>
            </h2>
            <Link href="/help/" className="row">
              Visit help center <ArrowUpRight />
            </Link>
          </div>
          <div>
            {questions.slice(0, 5).map(([q, a]) => (
              <details key={q}>
                <summary>
                  {q}
                  <Plus />
                </summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </section>
        <section className="end">
          <h2>
            What did <em>you</em> capture?
          </h2>
          <Create />
        </section>
      </main>
      <Footer />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "WebApplication",
            name: "OneAlbum",
            url: site + "/",
            applicationCategory: "MultimediaApplication",
            operatingSystem: "Web",
          }),
        }}
      />
    </>
  );
}
