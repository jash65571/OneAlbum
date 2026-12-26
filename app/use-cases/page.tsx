import { Edition } from "@/components/edition";
import { meta } from "@/components/reading";
import { detail, invite } from "@/components/data";
import { demos, examples } from "@/components/model";
import { Book } from "@/components/print";
import Link from "next/link";
import { ArrowRight, ArrowUpRight } from "lucide-react";

export const metadata = meta(
  "Use cases",
  "Explore sample albums and guest invitations for weddings, trips, family gatherings and parties.",
  "use-cases",
);
const occasions = [
  [
    "vows",
    "Weddings",
    "Print a heart-shaped QR invitation for each table. Guests can send you the photos they took between the ceremony and the last dance.",
  ],
  [
    "como",
    "Group trips",
    "Send one link in the trip chat. Add the originals you receive under each friend’s name so you can find their photos later.",
  ],
  [
    "coast",
    "Family days",
    "Start a new book for every summer. Keep them in a family circle and mark the photos you’d like to print with a heart.",
  ],
  [
    "lisbon",
    "Parties",
    "Set out a QR sign before the first guests arrive. After the party, filter the album to Videos and replay the countdown.",
  ],
];
export default function Page() {
  return (
    <Edition
      label="Use cases"
      title={
        <>
          Four occasions, <em>four albums.</em>
        </>
      }
      lead="Open a book to explore a sample collection, or try the invitation your guests would see."
      front={1}
    >
      {occasions.map(([id, title, copy]) => {
        const a = demos.find((a) => a.id === id)!;
        return (
          <section className="editionRow" key={id}>
            <Link
              className="displayBook"
              href={detail(id)}
              aria-label={"Open " + a.name}
            >
              <Book a={a} item={examples.find((m) => m.album === a.id)} />
            </Link>
            <div>
              <h2>{title}</h2>
              <p>{copy}</p>
              <div className="featureLinks">
                <Link className="row" href={detail(id)}>
                  Browse album <ArrowRight />
                </Link>
                <Link className="row" href={invite(id, "upload")}>
                  Guest invitation <ArrowUpRight />
                </Link>
              </div>
            </div>
          </section>
        );
      })}
    </Edition>
  );
}
