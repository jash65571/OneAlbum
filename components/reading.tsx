import { Header, Footer } from "./ui";
import { site } from "./data";
export function meta(title: string, description: string, path: string) {
  const url = site + "/" + path + "/";
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      title,
      description,
      url,
      images: [site + "/photos/lake.webp"],
    },
  };
}
export function Reading({
  name,
  lead,
  sections,
}: {
  name: string;
  lead: string;
  sections: string[][];
}) {
  return (
    <>
      <Header />
      <main className="reading">
        <h1>{name}</h1>
        <p>{lead}</p>
        <div className="textCols">
          <nav>
            {sections.map(([title], i) => (
              <a key={i} href={"#section-" + i}>
                {title}
              </a>
            ))}
          </nav>
          <div>
            {sections.map(([title, copy], i) => (
              <section key={title} id={"section-" + i}>
                <h2>{title}</h2>
                <p>{copy}</p>
              </section>
            ))}
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
