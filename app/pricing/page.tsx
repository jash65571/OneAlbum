import { Edition } from "@/components/edition";
import { meta } from "@/components/reading";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

export const metadata = meta(
  "Pricing",
  "AlbumDays is free in your browser. Learn about the 1 GB per album limit, guest sharing and backups.",
  "pricing",
);
const details = [
  [
    "What’s included?",
    "Create albums and circles, customize covers, print QR invitations, manage contributions and export original files. Guests can use the invitation without signing up.",
  ],
  [
    "How much fits?",
    "Each album holds up to 1 GB of your photos and videos, including files in Trash. Your device and browser may have less space available.",
  ],
  [
    "How do guests contribute?",
    "Guests using your browser can add files to the album directly. From their own phone they send files to you using a share app or a ZIP. You add the files you receive.",
  ],
  [
    "Where are files stored?",
    "Albums stay in this browser on this device. There is no cloud backup or automatic sync. Download the originals before you clear site data or switch devices.",
  ],
];
export default function Page() {
  return (
    <Edition
      label="Pricing"
      title={
        <>
          Free to use <em>in your browser.</em>
        </>
      }
      lead="The current version costs $0 for hosts and guests. You don’t need an account or a payment card."
      front={3}
    >
      <div className="priceList">
        {details.map(([title, copy]) => (
          <section key={title}>
            <h2>{title}</h2>
            <p>{copy}</p>
          </section>
        ))}
      </div>
      <div className="featureLinks">
        <Link className="row" href="/features/">
          Explore features <ArrowRight />
        </Link>
        <Link className="row" href="/help/">
          Visit help center <ArrowRight />
        </Link>
      </div>
    </Edition>
  );
}
