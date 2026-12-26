import type { ReactNode } from "react";
import { Create, Footer, Header } from "./ui";
import { Book } from "./print";
import { demos, examples } from "./model";

export function Edition({
  label,
  title,
  lead,
  children,
  front = 0,
}: {
  label: string;
  title: ReactNode;
  lead: string;
  children: ReactNode;
  front?: number;
}) {
  const fan = [
    ...demos.filter((_, i) => i !== front).slice(0, 2),
    demos[front],
  ];
  return (
    <>
      <Header />
      <main className="edition">
        <div className="editionIntro">
          <div>
            <div className="eyebrow">{label}</div>
            <h1>{title}</h1>
            <p>{lead}</p>
            <Create />
          </div>
          <div className="fan" aria-hidden="true">
            {fan.map((a) => (
              <span key={a.id}>
                <Book a={a} item={examples.find((m) => m.album === a.id)} />
              </span>
            ))}
          </div>
        </div>
        {children}
      </main>
      <Footer />
    </>
  );
}
