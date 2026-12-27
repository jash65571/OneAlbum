import { readFileSync } from "node:fs";
import { notFound } from "next/navigation";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { site } from "@/components/data";
import { meta, brandLogo } from "@/components/seo";
import { Header, Footer, Create } from "@/components/ui";
import { lessons } from "@/components/lessons";
import { LessonPlayer } from "@/components/lesson-player";
import "../../guides/journal.css";
import "./theatre.css";
export const dynamicParams = false;
export const generateStaticParams = () => lessons.map(({ slug }) => ({ slug }));
type Params = { params: Promise<{ slug: string }> };
const lookup = async ({ params }: Params) => {
  const { slug } = await params;
  return lessons.find((v) => v.slug === slug) ?? notFound();
};
export async function generateMetadata(props: Params) {
  const v = await lookup(props);
  const data = meta(v.name + " | Video", v.text, "watch/" + v.slug);
  const images = [
    {
      url: site + "/field/notes/" + v.n + ".jpg",
      alt: v.title,
      width: 1080,
      height: 1350,
    },
  ];
  return {
    ...data,
    openGraph: {
      ...data.openGraph,
      type: "video.other" as const,
      images,
      videos: [{ url: v.mp4, type: "video/mp4" }],
    },
    twitter: { ...data.twitter, images },
  };
}
export default async function Watch(props: Params) {
  const v = await lookup(props);
  const cues = readFileSync("public/field/notes/" + v.n + ".vtt", "utf8")
    .trim()
    .split(/\r?\n\r?\n/)
    .slice(1)
    .map((c) => c.split(/\r?\n/).slice(1).join(" "));
  const schema = {
    "@context": "https://schema.org",
    "@type": "VideoObject",
    name: v.name,
    description: v.text,
    thumbnailUrl: v.image,
    contentUrl: v.mp4,
    uploadDate: v.uploadDate,
    mainEntityOfPage: site + "/watch/" + v.slug + "/",
    duration: "PT12S",
    inLanguage: "en",
    transcript: cues.join(" "),
    publisher: { "@type": "Organization", name: "AlbumDays", logo: brandLogo },
    isAccessibleForFree: true,
  };
  return (
    <>
      <Header />
      <main className="journal">
        <article className="screening">
          <div>
            <Link className="underline" href="/guides/">
              Field guide
            </Link>
            <small>
              {" "}
              / Film {String(lessons.indexOf(v) + 1).padStart(2, "0")} · 12 sec
            </small>
            <h1>{v.name}</h1>
          </div>
          <LessonPlayer key={v.n} n={v.n} name={v.name} />
          <div>
            <p>{v.text}</p>
            <h2>Transcript</h2>
            <ol>
              {cues.map((s, i) => (
                <li key={s}>
                  <span>0:0{i * 4}</span> {s}
                </li>
              ))}
            </ol>
            <div className="jActions">
              <Link className="pill outline" href={"/guides/" + v.slug + "/"}>
                Full guide <ArrowUpRight />
              </Link>
              <Create />
            </div>
          </div>
        </article>
        <section className="jRelated">
          <h2>More short films</h2>
          {lessons
            .filter((l) => l !== v)
            .map((l) => (
              <Link
                key={l.slug}
                prefetch={false}
                href={"/watch/" + l.slug + "/"}
              >
                {l.name}
                <ArrowUpRight />
              </Link>
            ))}
        </section>
      </main>
      <Footer />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(schema).replaceAll("<", "\\u003c"),
        }}
      />
    </>
  );
}
