import Link from "next/link";
import { DailyNote } from "@/components/field-note";
import { ArrowUpRight, ArrowDown, Rss } from "lucide-react";
import { Header, Footer } from "@/components/ui";
import { meta } from "@/components/seo";
import { site, photos, cloud, base } from "@/components/data";
import guides from "@/growth/guides.json";
import { Recommendation } from "@/components/guide-tools";
import "./journal.css";
export const metadata = meta(
  "Photo sharing guides, QR signs and free tools",
  "Make a photo collection sign, plan space for guest uploads, download event templates and learn how to share a private gallery.",
  "guides",
);
export default function Index() {
  const list = guides.map((g, i) => ({ ...g, i }));
  return (
    <>
      <Header />
      <main className="journal">
        <section className="jIntro">
          <div>
            <small>AlbumDays / Field guide</small>
            <h1>
              Pass the <em>camera.</em>
            </h1>
            <p>
              From the first invitation to the last download. Practical tools
              and notes for the person keeping the pictures.
            </p>
            <div className="jActions">
              <a className="pill solid" href="#tools">
                Free tools <ArrowDown />
              </a>
              <a className="pill outline" href="#notes">
                Read the guides
              </a>
            </div>
          </div>
          <Link className="jCover" href={"/guides/" + guides[0].slug + "/"}>
            <img
              width="900"
              height="920"
              src={photos + "vows0.webp"}
              alt={guides[0].alt}
              fetchPriority="high"
            />
            <span>
              01 / Weddings <ArrowUpRight />
            </span>
          </Link>
        </section>
        <DailyNote />
        <div className="jActions">
          <Link
            className="row underline"
            prefetch={false}
            href="/watch/wedding-photo-qr-code/"
          >
            Watch the 12-second films <ArrowUpRight />
          </Link>
        </div>
        {[
          ["tools", "At the worktable."],
          ["notes", "In the field."],
          ["other", "Español · Français · Português · Deutsch"],
        ].map(([id, label]) => (
          <section className="jShelf" key={id} id={id}>
            <h2>{label}</h2>
            <div className="jGrid">
              {list
                .filter((g) =>
                  g.lang !== "en"
                    ? id === "other"
                    : g.tool && g.tool !== "partner"
                      ? id === "tools"
                      : id === "notes",
                )
                .map((g) => (
                  <Link
                    key={g.slug}
                    lang={g.lang}
                    prefetch={false}
                    href={"/guides/" + g.slug + "/"}
                  >
                    <span>
                      <img
                        loading="lazy"
                        width="620"
                        height="410"
                        alt={g.alt}
                        src={base + "/field/sizes/card-" + g.photo + ".webp"}
                      />
                    </span>
                    <small>
                      {String(g.i + 1).padStart(2, "0")} / {g.section}
                    </small>
                    <h3>
                      {g.title} <ArrowUpRight />
                    </h3>
                    <p>{g.description}</p>
                  </Link>
                ))}
            </div>
          </section>
        ))}
        <div className="jActions">
          {cloud && (
            <a className="pill outline" href="/field-notes.xml">
              <Rss /> Field notes RSS
            </a>
          )}
          <Recommendation slug="" />
          {process.env.NEXT_PUBLIC_LETTERS_URL && cloud && (
            <a
              className="underline"
              rel="noreferrer"
              href={process.env.NEXT_PUBLIC_LETTERS_URL}
            >
              Subscribe to event tips
            </a>
          )}
        </div>
      </main>
      <Footer />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "ItemList",
            name: "AlbumDays field guide",
            itemListElement: guides.map((g, i) => ({
              "@type": "ListItem",
              position: i + 1,
              url: site + "/guides/" + g.slug + "/",
              name: g.title,
            })),
          }),
        }}
      />
    </>
  );
}
