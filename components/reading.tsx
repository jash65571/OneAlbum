import Link from "next/link";
import { Header, Footer } from "./ui";
export { meta } from "./seo";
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
        <div className="serviceLinks">
          <small>Updated 27 December 2026</small>
          <Link className="underline" href="/support/">
            Contact support
          </Link>
          <Link className="underline" href="/privacy/">
            Privacy
          </Link>
          <Link className="underline" href="/refunds/">
            Refunds
          </Link>
          <Link className="underline" href="/acceptable-use/">
            Acceptable use
          </Link>
        </div>
      </main>
      <Footer />
    </>
  );
}
