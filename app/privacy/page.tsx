import { cloud } from "@/components/data";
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
      lead={
        cloud
          ? "You choose what to share. Your library is private by default."
          : "AlbumDays keeps your library in the browser you use to create it."
      }
      sections={
        cloud
          ? [
              [
                "Your library",
                "AlbumDays uses Cloudflare Workers, D1 and R2 for your account, album details, contributor names, favorites, private notes, image similarity data, media details and previews. The browser may extract dimensions, duration, camera model and capture date. AlbumDays keeps originals in private Backblaze B2 storage in the United States and a second private copy in Cloudflare R2. The service can process files to provide access and downloads. You can export a private offline backup from Settings, including Trash and private notes. Library backups can be protected with a password on your device. We never receive this password and cannot recover it. Without a password, anyone with the backup can read it. Account data downloads and ZIP files are unencrypted.",
              ],
              [
                "Sign-in and preferences",
                "We store your passkey public credentials and a digest of your recovery code. Your device keeps the private key. Session cookies expire within 30 days. Guest access cookies last up to one day. Theme, layout and temporary resume information use browser storage. Sign out on shared devices.",
              ],
              [
                "Guest links",
                "Anyone with a collection link can see the album title, optional host and selected cover and send originals to the host. A gallery link with originals allows downloads, including embedded camera and location information. Previews only shares smaller photos and video posters without the original files or contributor names. Recipients can still save what they see. Hosts can choose 1, 7, 30 or 90 days. Existing links keep their earlier permissions until revoked or expired. Hosts can pause uploads, hold new contributions for approval or revoke links. Files awaiting approval are visible only to the host. Contributor names are self-reported.",
              ],
              [
                "Service requests",
                "Cloudflare processes connection information and sampled operational diagnostics. Short-lived traffic counters help prevent abuse. We do not sell your photos or use advertising trackers. Information may be processed outside your country.",
              ],
              [
                "Field guide and measurement",
"Public pages count visits, resource use, video plays and endings, and album creation actions in daily totals. We count broad sources such as search or guest recommendations and a campaign day. We keep the totals for about 90 days. We do not store your address, identity, search query, referrer URL or invitation in these counters. They use no analytics cookies. We skip these events when your browser signals Do Not Track or Global Privacy Control. Guest, library and staff pages send none. Sign text, QR addresses, code images, dates and calculator selections stay on your device. Only a public guide address is offered when you share a guide.",
],
[
"Support and moderation",
                "When you contact us, we store your message, time, request category and any related account, album or file reference. The pilot inbox is unmonitored while staff access is locked. If the service is staffed, authorized operators can reply and apply safety restrictions. A guest report uses a private code. Anyone with the code can read and reply. We remove closed requests after 90 days and other inactive requests after a year. Signed-in requests are removed on account deletion.",
              ],
              [
                "Billing",
                "Where paid plans are available, Stripe handles checkout, contact and payment details. AlbumDays stores a customer reference, plan and payment status, charge references, amounts and subscription dates. We do not store card numbers. We retain closed orders with payment records for up to seven years for accounting and disputes. Deleting an account removes the local customer link. Stripe maintains separate records.",
              ],
              [
                "Security records",
                "We use request limits, access records and service counters to protect libraries and investigate abuse. You can review recent sign-ins, passkey changes, recovery, account data export requests and link resets in Settings. We keep operational counters for 30 days, webhook delivery references for 35 days and audit entries for 180 days. Hosting providers may have separate retention periods. Cleanup runs on a schedule and may take longer after an outage.",
              ],
              [
                "Your choices",
                "We process account and media information to provide the service you request, protect it from abuse and meet legal obligations. In Settings you can correct your name, download your account data, export originals, remove files and end sessions. Open Support for access, correction, objection, restriction, deletion or portability requests, including if you are a guest. We may need to verify your authority. You may contact your local privacy regulator.",
              ],
              [
                "Removing data",
                "Trash is kept until restored or permanently deleted. Permanent deletion immediately removes library access and queues removal of both copies and their previews. Incomplete uploads expire after 24 hours. Provider backups can retain data for their recovery window. You can delete your account in Settings after removing your files. Previously exported or shared copies are unaffected.",
              ],
            ]
          : [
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
            ]
      }
    />
  );
}
