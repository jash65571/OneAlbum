import { cloud } from "@/components/data";
import { PriceSheet } from "@/components/billing";
import { Edition } from "@/components/edition";
import { meta } from "@/components/reading";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

export const metadata = meta(
  "Pricing",
  cloud
    ? "Collect guest photos and videos for free. Store up to 1 GB per album and 2 GB per account."
    : "AlbumDays is free in your browser. Learn about the 1 GB per album limit, guest sharing and backups.",
  "pricing",
);
const details = [
  [
    "What’s included?",
    "Create albums and circles, customize covers, print QR invitations, manage contributions and export original files. Guests can use the invitation without signing up.",
  ],
  [
    "How much fits?",
    cloud
      ? "Free libraries get up to 1 GB per album and 2 GB per account. Trash and incomplete uploads count. New uploads can pause when shared capacity is reached."
      : "Each album holds up to 1 GB of your photos and videos, including files in Trash. Your device and browser may have less space available.",
  ],
  [
    "How do guests contribute?",
    cloud
      ? "Guests can send photos and videos straight to your album with a QR code or link. No guest account needed."
      : "Guests using your browser can add files to the album directly. From their own phone they send files to you using a share app or a ZIP. You add the files you receive.",
  ],
  [
    "Where are files stored?",
    cloud
      ? "We keep originals in private Backblaze B2 storage and a second copy with previews in Cloudflare R2. Download originals at any time while available. Keep your own backups."
      : "Albums stay in this browser on this device. There is no cloud backup or automatic sync. Download the originals before you clear site data or switch devices.",
  ],
];
export default function Page() {
  return (
    <Edition
      label="Pricing"
      title={
        <>
          Free to use <em>{cloud ? "on your devices." : "in your browser."}</em>
        </>
      }
      lead={
        cloud
          ? "Free for hosts and guests. Sign in with a passkey to host an album. No payment card required."
          : "The current version costs $0 for hosts and guests. You don’t need an account or a payment card."
      }
      front={3}
    >
      {cloud && <PriceSheet />}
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
