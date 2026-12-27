import { cloud } from "@/components/data";
import { Edition } from "@/components/edition";
import { meta } from "@/components/reading";
import { photos } from "@/components/data";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

export const metadata = meta(
  "Features",
  "Try QR invitations, filter photos by guest, recover deleted files and export original photos and videos.",
  "features",
);
const features = [
  [
    "Invite with a QR code",
    cloud
      ? "Pick a shape, then print your QR code or send the link. Friends can add original photos and videos straight from their phones."
      : "Pick a shape, then print a sign for the tables or send the link in a message. Guests in your browser can add files directly. On another device, they choose their files and send them back to you.",
    "vows3",
    "Try an invitation",
    "/#how",
  ],
  [
    "Find one person’s photos",
    "Tap a name to see what they shared. Combine contributors, filter for videos or search for a filename. Hold and slide across the photos to select a whole sequence.",
    "lisbon15",
    "Try the Lisbon album",
    "/library/?album=lisbon",
  ],
  [
    "Choose what stays",
    "Open Manage uploads in your album to pause contributions or move files to Trash. Each group in Trash shows the original album, so you can restore a single photo or the whole set.",
    "coast2",
    "Open my albums",
    "/library/",
  ],
  [
    "Save the originals",
    "Pick a few favorites to download or save an entire album as a ZIP. The full files keep their original quality. Keep your own backup of important memories.",
    "como1",
    "Browse a sample album",
    "/library/?album=como",
  ],
];
export default function Page() {
  return (
    <Edition
      label="Features"
      title={
        <>
          From the first photo <em>to the last dance.</em>
        </>
      }
      lead="Give guests one place to start. Sort their photos and videos, then save the moments you want to keep."
    >
      {features.map(([title, copy, photo, action, href]) => (
        <section className="editionRow" key={title}>
          <Link className="editionPhoto" aria-label={action} href={href}>
            <img loading="lazy" src={photos + photo + ".webp"} alt="" />
          </Link>
          <div>
            <h2>{title}</h2>
            <p>{copy}</p>
            <div className="featureLinks">
              <Link className="row" href={href}>
                {action}
                <ArrowRight />
              </Link>
            </div>
          </div>
        </section>
      ))}
    </Edition>
  );
}
