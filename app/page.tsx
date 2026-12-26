import { Hero } from "@/components/hero";
import { Demo } from "@/components/demo";
import { Story } from "@/components/story";
import { Footer, Create } from "@/components/ui";
import { questions, site } from "@/components/data";
import {
  appIcon,
  brandLogo,
  description,
  meta,
  name,
  preview,
} from "@/components/seo";
import Link from "next/link";
import { Plus, ArrowUpRight } from "lucide-react";
export const metadata = meta(
  "AlbumDays — Collect guest photos and videos with a QR code",
  description,
  "",
);

const publisher = { "@id": site + "/#organization" };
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
            "@graph": [
              {
                "@type": "Organization",
                ...publisher,
                name,
                url: site + "/",
                logo: brandLogo,
                image: preview().url,
              },
              {
                "@type": "WebSite",
                name,
                url: site + "/",
                description,
                image: preview().url,
                publisher,
              },
              {
                "@type": "WebApplication",
                name,
                url: site + "/",
                description,
                image: appIcon,
                publisher,
                applicationCategory: "MultimediaApplication",
                operatingSystem: "Web",
              },
            ],
          }),
        }}
      />
    </>
  );
}
