import { Header, Footer, Create } from "@/components/ui";
import { questions } from "@/components/data";
import { meta } from "@/components/reading";
import { Plus, ArrowUpRight } from "lucide-react";
import Link from "next/link";
export const metadata = meta(
  "Help center",
  "Answers about guest links, local storage, albums, supported files and downloads.",
  "help",
);
export default function Page() {
  return (
    <>
      <Header />
      <main className="reading">
        <h1>Help center</h1>
        <p>
          Get started with your first album or find a photo you’ve already
          saved.
        </p>
        <div className="textCols">
          <nav>
            <Create />
            <Link className="row" href="/library/?view=samples">
              Sample albums <ArrowUpRight />
            </Link>
          </nav>
          <div>
            {questions.map(([title, copy]) => (
              <details key={title}>
                <summary>
                  {title}
                  <Plus />
                </summary>
                <p>{copy}</p>
              </details>
            ))}
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
