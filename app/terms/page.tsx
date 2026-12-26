import { Reading, meta } from "@/components/reading";
export const metadata = meta(
  "Terms of use",
  "Guidelines for using AlbumDays and sharing original media.",
  "terms",
);
export default function Page() {
  return (
    <Reading
      name="Terms of use"
      lead="Use AlbumDays to collect, organize and share photos and videos you have permission to use."
      sections={[
        [
          "Your content",
          "You keep your rights to your files. Only add or share media you are authorized to use. Respect the privacy of the people in your photos and videos. Avoid sharing sensitive details in album names.",
        ],
        [
          "Responsible use",
          "Do not distribute unlawful, abusive, deceptive or harmful content, impersonate a host, or use a guest link to solicit files without permission. Confirm the host and destination before sending anything.",
        ],
        [
          "Storage and exports",
          "AlbumDays stores up to 1 GB of added originals per album, subject to browser limits. It provides no cloud backup or recovery service. Keep a separate copy of anything you want to preserve. Export your files before changing browsers or clearing data.",
        ],
        [
          "Availability",
          "This version is free to use. Features may change, and file playback and device sharing depend on your browser. Opening an invitation on another device does not automatically transfer files.",
        ],
      ]}
    />
  );
}
