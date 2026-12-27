// Public URL of the original installation. Bookmarks and printed invites use it.
export const base = "/OneAlbum";
export const archiveSite = "https://jash65571.github.io" + base;
export const cloudOrigin = process.env.NEXT_PUBLIC_CLOUD_ORIGIN || "";
export const cloud = !!cloudOrigin;
export const upgradeOrigin = process.env.NEXT_PUBLIC_UPGRADE_ORIGIN || "";
export const site = cloud ? cloudOrigin + base : upgradeOrigin ? upgradeOrigin + base : archiveSite;
export const brand = "AlbumDays";
export const kitPath = "/brand/AlbumDays-Ultra-HD";
export const kit = base + kitPath;
export const photos = base + "/photos/";
export const samples = [
  {
    id: "como",
    host: "Alex",
    welcome:
      "From the ferry to the last swim, we’d love to see Como through your eyes.",
    cloth: 3,
    name: "Summer in Como",
    label: "Lake Como, ’26",
    place: "Lake Como, Italy",
    date: "2026-07-18",
    type: "Trip",
    bg: "lake",
    alt: [
      "Friends laughing together on a boat on Lake Como",
      "Pink flowers around a lakeside villa",
      "Striped umbrellas on the dock",
      "Lunch with fresh tomatoes and pasta",
      "Sunset over the lake",
    ],
  },
  {
    id: "vows",
    host: "Mia & Luca",
    welcome:
      "Thank you for celebrating with us. We’d love to see the little moments we missed.",
    cloth: 1,
    name: "Mia & Luca",
    label: "Mia & Luca",
    place: "Tuscany, Italy",
    date: "2026-06-06",
    type: "Wedding",
    bg: "vows3",
    alt: [
      "Newlyweds under a shower of petals",
      "Garden roses at dusk",
      "Dancing with the bride",
      "A candlelit supper under the trees",
    ],
  },
  {
    id: "coast",
    host: "Sam",
    welcome:
      "Did you catch the dog’s first swim? Share your favorite moments from the beach.",
    cloth: 0,
    name: "Beach days",
    label: "Beach days",
    place: "Big Sur, California",
    date: "2026-05-24",
    type: "Family",
    bg: "coast3",
    alt: [
      "A girl riding on her dad’s shoulders at the beach",
      "Retriever playing in the surf",
      "A camper van with surfboards",
      "Afternoon light on the coast",
    ],
  },
  {
    id: "lisbon",
    host: "Inês",
    welcome:
      "So glad we rang in the new year together. Show us your view of midnight.",
    cloth: 2,
    name: "Midnight in Lisbon",
    label: "Lisbon, ’25",
    place: "Lisbon, Portugal",
    date: "2025-12-31",
    type: "Friends",
    bg: "lisbon8",
    alt: [
      "Friends laughing above the rooftops of Lisbon",
      "A yellow tram in golden light",
      "Espresso and pastéis de nata",
      "Blue tiles in the afternoon sun",
      "Sunset on the Tagus",
      "Red ranunculus outside the florist",
      "A friend behind the camera",
      "Washing on a pink balcony",
      "Lisbon at blue hour",
      "A mirror ball above the dance floor",
      "Dancing in silver",
      "Red candles on the dinner table",
      "A toast to the new year",
      "A sparkler on the terrace",
      "A black cat on the balcony",
      "Friends under a shower of confetti",
      "Cherries on a chocolate cake",
      "Watching the sky from the balcony",
    ],
  },
];
export const detail = (id: string) =>
  "/library/?album=" + encodeURIComponent(id);
export const fmt = (date: string) =>
  new Date(date + "T12:00:00").toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
export function today() {
  const d = new Date();
  return new Date(d.getTime() - 60000 * d.getTimezoneOffset())
    .toISOString()
    .slice(0, 10);
}
export function invite(id: string, mode: "upload" | "view" | "preview") {
  return "/guest/?album=" + encodeURIComponent(id) + "&mode=" + mode;
}
export const questions = [
  ...(cloud
    ? [
        [
          "How do I sign in on a new device?",
          "Choose Sign in with a passkey. Use your synced passkey or approve with a nearby device. Save a single-use recovery code in Settings before losing access. Using it replaces old passkeys and closes other sessions. Save a new code afterwards. Without a passkey or code we cannot recover a library.",
        ],
        [
          "Can I import a library from my browser?",
          "In the browser where you created your albums, open Settings and choose Export library. Sign in here, open Settings and choose that backup. After the import, check your photos, videos, favorites and Trash. Create fresh QR invitations for cloud albums. Old guest links only work with the original browser library.",
        ],
      ]
    : []),
  ...(cloud
    ? ([
        [
          "How do I find similar photos?",
          "Open Search in the gallery and choose Similar. Review the groups before moving anything to Trash. The visual comparison uses previews and can miss matches. Identical originals in the same album are skipped. Search also finds camera models, capture dates and your private notes.",
        ],
        [
          "How do I pause a transfer?",
          "Choose Pause upload to stop the queue. Resume it in the same window or select the original files again on this device within 24 hours. A large download may ask where to save the file. Keep the tab open until it finishes.",
        ],
      ] as [string, string][])
    : []),
  [
    "How do I collect photos from guests?",
    cloud
      ? "Open an album and choose Share. Send a Collect photos link or print its QR sign. Guests upload originals directly. The library checks for updates while it’s open. Under View only, select Previews only to share photos and video posters without the originals. Choose a lifetime of 1, 7, 30 or 90 days for new links. Reset guest links revokes all earlier invitations."
      : "Create an album and open Share. Enter a host name if you want it on the invitation, then copy the link or print a QR sign. Guests in this browser can add files directly. On another device they send originals back using their share menu or a ZIP. Add the files you receive to your album. There is no automatic sync.",
  ],
  [
    "Do guests need an account or an app?",
    "No. A guest can use a browser to choose photos or videos. Adding a display name is optional. They can use the guest link or scan the album’s QR code.",
  ],
  [
    "Where are my photos saved?",
    cloud
      ? "Backblaze B2 holds your originals. Cloudflare stores a second private copy, previews and album details. Check backup status in Settings. Sign in with your passkey on another device. Keep your own backup of important files."
      : "AlbumDays stores originals in your browser on this device. Clearing site data, leaving private browsing, or running out of browser storage can remove them. Keep your own backup and use Download all to export a ZIP.",
  ],
  [
    "Are photos compressed?",
    "AlbumDays creates smaller previews for browsing. When you download your files, you get the original bytes, including any embedded location and camera details.",
  ],
  [
    "Can I group albums together?",
    cloud
      ? "Yes. Create a circle, then select the albums it should contain. Circles organize your private library across devices. They do not grant access to anyone."
      : "Yes. Open Circles in My albums to create a group, then choose that circle when creating or editing an album. Circles organize albums locally for now.",
  ],
  [
    "Which files can I add?",
    cloud
      ? "Choose JPEG, PNG, WebP, GIF, AVIF, BMP, HEIC, HEIF, camera RAW, MP4, WebM, MKV or MOV. Preview and playback depend on the device and codec. Originals are kept even when a preview fails. Open File details on another device to rebuild a missing preview. Free libraries get up to 1 GB per album and 2 GB per account, including Trash and pending transfers. If interrupted, reselect the same file on this device within 24 hours to resume."
      : "Choose JPEG, PNG, WebP, GIF, AVIF, MP4, WebM or MOV files. Playback depends on your browser and the video codec. AlbumDays allows up to 1 GB per album, subject to available device space.",
  ],
  [
    "How can I select several photos at once?",
    "Drag across photos, or hold one on a touchscreen and slide. Drag back to shorten the range. You can also tap Select, then tap individual files. Shift-click selects a range and Ctrl A or ⌘ A selects all visible matches. Tap the selection count to review, then favorite, download or move the files to Trash.",
  ],
  [
    "What can an album owner do?",
    cloud
      ? "In Manage uploads, turn on Review guest uploads to keep new contributions private until you approve them. You can also download files, move them to Trash or pause uploads for everyone. Use Share to revoke guest links. Upload names are chosen by guests, so they do not verify identity."
      : "Open your album and choose Manage uploads. Select a contributor’s files or expand their row to choose individual photos and videos. You can download your selection or review it before moving it to Trash. Turn off Guest uploads to pause contributions in this browser. Other devices can still send files manually. Anyone with access to this browser profile can open the owner library.",
  ],
  [
    "How do I find one person’s uploads?",
    "Tap a contributor’s stack above the photos. Choose multiple people to combine their uploads, or tap Everyone to start over. Names come from the upload form, so people who use the same name share a stack. Search narrows the group by filename or media type. Hidden files leave your selection.",
  ],
  [
    "Can I get a deleted photo back?",
    cloud
      ? "Open Trash to restore files or whole albums. Earlier individual deletions remain in Trash. Permanent deletion removes access immediately and queues cleanup from private storage."
      : "Open Trash in your library or follow the Trash link in an album. Restore one file, a selection or a whole group. Restoring a deleted album leaves earlier individual deletions in Trash. Originals there count toward the album limit. Delete forever and Empty Trash permanently remove files from this browser.",
  ],
  [
    "How do I find keyboard shortcuts?",
    "Press Ctrl K or ⌘ K for quick search and actions. In the viewer, use the arrow keys to browse and Escape to close. Open Settings to start a short tour.",
  ],
];
