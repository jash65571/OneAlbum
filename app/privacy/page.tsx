import { Reading, meta } from "@/components/reading";
export const metadata = meta(
  "Privacy",
  "Where AlbumDays stores your files and what happens when you share them.",
  "privacy",
);
export default function Page() {
  return (
    <Reading
      name="Privacy"
      lead="AlbumDays keeps your library in the browser you use to create it."
      sections={[
        [
          "Your library",
          "Original files, previews, favorites, contributor names, circles and album details are saved in IndexedDB on this device. Your theme, grid preference, QR choices and optional display name use local storage. Anyone using the same browser profile can open this library. Use your own device and keep separate backups.",
        ],
        [
          "Guest links",
          "A QR code contains the guest link. Anyone with the link can read the album title, identifier, cover colors, preset artwork number and optional host name. The link includes no private cover photo. Public example galleries contain generated photos and videos. Files you add to those galleries stay local.",
        ],
        [
          "File sharing",
          "When you share files, you choose the recipient and app. Original files may contain location, time and device details. The app you choose handles the transfer under its own privacy settings. AlbumDays cannot remove copies you have already sent.",
        ],
        [
          "Site requests",
          "GitHub Pages hosts this site and receives standard web requests including the page address and network information. AlbumDays uses no advertising trackers or third-party analytics. The site serves its own fonts, examples and scripts.",
        ],
        [
          "Removing data",
          "Moving files or albums to Trash keeps them in this browser until you restore them, choose Delete forever or empty Trash. Clearing site data removes the local library and preferences. It does not remove copies you downloaded or sent to others.",
        ],
      ]}
    />
  );
}
