import Link from "next/link";
import { LessonPlayer } from "@/components/lesson-player";
import { Reminder } from "@/components/field-note";
import plan from "@/growth/campaign.json";
import { readFileSync } from "node:fs";
import { notFound } from "next/navigation";
import { ArrowUpRight, ArrowLeft } from "lucide-react";
import { Header, Footer, Create } from "@/components/ui";
import { meta, brandLogo } from "@/components/seo";
import { site, photos, base } from "@/components/data";
import guides from "@/growth/guides.json";
import { GuideTool, Recommendation } from "@/components/guide-tools";
import "../journal.css";
export const dynamicParams = false;
export const generateStaticParams = () => guides.map(({ slug }) => ({ slug }));
type Props = { params: Promise<{ slug: string }> };
const lookup = (slug: string) =>
  guides.find((g) => g.slug === slug) ?? notFound();
const series = guides.filter((g, i) => i === 0 || g.lang !== "en");
const url = (g: (typeof guides)[number]) => site + "/guides/" + g.slug + "/";
export async function generateMetadata({ params }: Props) {
  const g = lookup((await params).slug);
  const data = meta(g.seo, g.description, "guides/" + g.slug);
  const languages = series.includes(g)
    ? Object.fromEntries([
        ...series.map((s) => [s.lang, url(s)]),
        ["x-default", url(guides[0])],
      ])
    : undefined;
  const images = [
    {
      url: site + "/field/" + g.slug + ".jpg",
      width: 1200,
      height: 630,
      alt: g.title,
    },
  ];
  return {
    ...data,
    alternates: { canonical: url(g), languages },
    openGraph: {
      ...data.openGraph,
      type: "article",
      locale:
        (
          { es: "es_ES", fr: "fr_FR", pt: "pt_BR", de: "de_DE" } as Record<
            string,
            string
          >
        )[g.lang] || "en_US",
      images,
    },
    twitter: { ...data.twitter, images },
  };
}
export default async function Guide({ params }: Props) {
  const g = lookup((await params).slug),
    clip = plan.posts.find((p) => p.format === "reel" && p.slug === g.slug),
    n = String(clip?.day).padStart(2, "0"),
    publisher = {
      "@type": "Organization",
      name: "AlbumDays",
      url: site + "/",
      logo: brandLogo,
    };
  const related = g.related.map((i) => guides[i]);
  const label =
    g.lang === "es"
      ? ["Crear un álbum", "También en inglés", "Compartir la guía"]
      : g.lang === "fr"
        ? ["Créer un album", "À lire en anglais", "Partager le guide"]
        : g.lang === "de"
          ? ["Album erstellen", "Auf Englisch weiterlesen", "Anleitung teilen"]
          : g.lang === "pt"
            ? ["Criar um álbum", "Leia também em inglês", "Compartilhar o guia"]
            : ["Create an album", "Read next", "Share this guide"];
  return (
    <>
      <div lang="en">
        <Header />
      </div>
      <main className="journal" lang={g.lang}>
        <article>
          <div className="jIntro">
            <div>
              <Link href="/guides/" className="row" lang="en">
                <ArrowLeft /> Field guide
              </Link>
              <h1>{g.title}</h1>
              <p>{g.lead}</p>
              {series.includes(g) && (
                <nav aria-label="Language" className="jActions">
                  {series.map((s) => (
                    <a
                      href={base + "/guides/" + s.slug + "/"}
                      hrefLang={s.lang}
                      lang={s.lang}
                      key={s.lang}
                      aria-current={s === g ? "page" : undefined}
                    >
                      {s.lang === "en"
                        ? "English"
                        : s.lang === "es"
                          ? "Español"
                          : s.lang === "de"
                            ? "Deutsch"
                            : s.lang === "pt"
                              ? "Português"
                              : "Français"}
                    </a>
                  ))}
                </nav>
              )}
              {g.tool ? (
                <a href="#worktable" className="pill solid">
                  {" "}
                  {
                    (
                      {
                        sign: "Make a sign",
                        words: "Write a message",
                        space: "Calculate storage",
                        partner: "Get the kit",
                        proof: "Test a sign",
                        paper: "See templates",
                      } as Record<string, string>
                    )[g.tool]
                  }{" "}
                  <ArrowUpRight />
                </a>
              ) : (
                <Create>{label[0]}</Create>
              )}
            </div>
            <figure className="jCover">
              <img
                width="900"
                height="920"
                src={photos + g.photo + ".webp"}
                alt={g.alt}
                fetchPriority="high"
              />
              <span>
                {String(guides.indexOf(g) + 1).padStart(2, "0")} / {g.section}
              </span>
            </figure>
          </div>
          {g.tool && (
            <section id="worktable" aria-label={g.section} className="jBench">
              <GuideTool tool={g.tool} />
            </section>
          )}
          {g.tool === "paper" && <Reminder />}
          {clip && (
            <details className="jReel">
              <summary>
                Watch the 12-second walkthrough<span>{clip.title}</span>
              </summary>
              <div>
                <LessonPlayer key={n} n={n} name={clip.title} />
                <ol>
                  {readFileSync("public/field/notes/" + n + ".vtt", "utf8")
                    .split(/\r?\n/)
                    .filter(
                      (line) =>
                        line && !line.startsWith("00:") && line !== "WEBVTT",
                    )
                    .map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                </ol>
                <Link
                  prefetch={false}
                  href={"/watch/" + g.slug + "/"}
                  className="row underline"
                >
                  Watch with transcript <ArrowUpRight />
                </Link>
              </div>
            </details>
          )}
          <div className="jBody">
            <aside>
              <small>AlbumDays / {g.section}</small>
              <Recommendation slug={g.slug} label={label[2]} />
            </aside>
            <div>
              {g.body.map(([title, copy, source, link]) => (
                <section key={title}>
                  <h2>{title}</h2>
                  <p>{copy}</p>
                  {source && (
                    <a className="row underline" href={source} rel="noreferrer">
                      {link} <ArrowUpRight />
                    </a>
                  )}
                </section>
              ))}
              <Create>{label[0]}</Create>
            </div>
          </div>
        </article>
        <section className="jRelated">
          <h2>{label[1]}</h2>
          {related.map((s) => (
            <Link href={"/guides/" + s.slug + "/"} lang={s.lang} key={s.slug}>
              {s.title}
              <ArrowUpRight />
            </Link>
          ))}
        </section>
      </main>
      <div lang="en">
        <Footer />
      </div>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            "@context": "https://schema.org",
            "@graph": [
              {
                "@type": "Article",
                headline: g.title,
                description: g.description,
                inLanguage: g.lang,
                mainEntityOfPage: url(g),
                image: site + "/field/" + g.slug + ".jpg",
                author: publisher,
                publisher,
                datePublished: "2026-12-27",
              },
              {
                "@type": "BreadcrumbList",
                itemListElement: [
                  ["AlbumDays", site + "/"],
                  ["Field guide", site + "/guides/"],
                  [g.title, url(g)],
                ].map(([name, item], i) => ({
                  "@type": "ListItem",
                  position: i + 1,
                  name,
                  item,
                })),
              },
            ],
          }),
        }}
      />
    </>
  );
}
