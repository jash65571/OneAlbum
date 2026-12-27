import { cloud } from "@/components/data";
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
          cloud
            ? "Free accounts are limited to 2 GB, with up to 1 GB per album including Trash. Storage and transfer availability are subject to shared service limits. Maintain separate copies of important files and protect your passkeys and recovery code."
            : "AlbumDays stores up to 1 GB of added originals per album, subject to browser limits. It provides no cloud backup or recovery service. Keep a separate copy of anything you want to preserve. Export your files before changing browsers or clearing data.",
        ],
        [
          "Hosting and guests",
          "Only create an account if you can agree to these terms where you live. Hosts decide who receives invitations. Guests give the host access to submitted originals. You permit AlbumDays to store, copy, process and deliver files as needed to run the features you choose. Removing a file cannot recall copies other people saved.",
        ],
        [
          "Purchases and cancellation",
          "When offered, paid plans are subject to the allowance, amount and interval you select before payment. Recurring plans renew until canceled. Event passes end after 30 days. Use Settings to manage a subscription or Support for payment and withdrawal requests. Mandatory local consumer rights apply.",
        ],
        [
          "Service rules",
          "Follow our Acceptable use policy. We may pause uploads or revoke access to prevent abuse, limit costs or respond to a legal obligation. Use Support to request review. You may leave by canceling renewal, removing your files and deleting your account.",
        ],
        [
          "Availability",
          cloud
            ? "Hosts and guests can use the service free of charge. We may restrict abusive uploads or pause access when storage or traffic limits are reached. Public links should only be shared with trusted recipients."
            : "This version is free to use. Features may change, and file playback and device sharing depend on your browser. Opening an invitation on another device does not automatically transfer files.",
        ],
      ]}
    />
  );
}
