"use client";
import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, ArrowRight } from "lucide-react";
import { detail, invite, site } from "./data";
import { demos, examples } from "./model";
import { Book, coverItem, tint, Roll, Lockup } from "./print";
import { QRArt } from "./qr-art";

const occasions = [
  ["vows", "Wedding", "Heart"],
  ["como", "Trip", "Travel"],
  ["lisbon", "Party", "Ticket"],
] as const;

export function Demo() {
  const [choice, pick] = useState(0);
  const [id, , shape] = occasions[choice];
  const album = demos.find((a) => a.id === id)!;
  const guest = invite(id, "upload");
  return (
    <section
      id="how"
      className="sampleDemo"
      style={tint(album.cloth)}
      aria-label="Try AlbumDays"
    >
      <div className="demoCopy">
        <div className="eyebrow">How it works</div>
        <h2>
          Try a sample <em>invitation.</em>
        </h2>
        <p>
          Pick an occasion. Scan the code or tap the invitation to try adding a
          photo. Open the book to see the album.
        </p>
        <div className="demoTypes" role="group" aria-label="Sample occasion">
          {occasions.map(([key, text], i) => (
            <button
              key={key}
              aria-pressed={choice === i}
              onClick={() => pick(i)}
            >
              <Roll text={text} />
            </button>
          ))}
        </div>
      </div>
      <div className="demoSpread" key={id}>
        <Link
          className="demoCover"
          href={detail(id)}
          aria-label={"Open " + album.name}
        >
          <Book a={album} item={coverItem(album, examples)} />
        </Link>
        <Link
          className="demoInvite"
          href={guest}
          aria-label={"Try " + album.name + " invitation"}
        >
          <div className="sign">
            <span>{album.name}</span>
            <QRArt value={site + guest} shape={shape} cloth={album.cloth} />
            <b>Scan to share your photos</b>
            <Lockup paper />
          </div>
        </Link>
      </div>
      <div className="demoLinks row">
        <Link className="pill solid" href={guest}>
          Try guest page <ArrowUpRight />
        </Link>
        <Link className="row" href={detail(id)}>
          Browse album <ArrowRight />
        </Link>
      </div>
    </section>
  );
}
