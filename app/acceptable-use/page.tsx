import { Reading, meta } from "@/components/reading";
export const metadata = meta(
  "Acceptable use",
  "Share an invitation only with people you trust. Tell guests who can see, keep and download their originals.",
  "acceptable-use",
);
export default function Page() {
  return (
    <Reading
      name="Acceptable use"
      lead="Share an invitation only with people you trust. Tell guests who can see, keep and download their originals."
      sections={[
        [
          "Consent comes first",
          "Share media you own or have permission to use. Honor requests to remove a person’s image. Do not post intimate images without consent, exploit minors, expose private information or use the service to stalk, intimidate or harass.",
        ],
        [
          "Keep the event safe",
          "Do not share illegal material, sexual content involving minors, credible threats, hate targeting protected groups, deceptive impersonation, stolen work or instructions for harming people. Never use AlbumDays to distribute malware, collect credentials, send spam or run scams.",
        ],
        [
          "Respect service limits",
          "Do not automate account creation, circumvent access controls, guess invitations, scrape other libraries, evade quotas, interfere with transfers or submit files disguised as photos or videos. Hosts should pause uploads and reset links if a code reaches the wrong audience.",
        ],
        [
          "Reports and copyright",
          "Use Report this album from a cloud invitation, or open Support and select Report abuse or Copyright. Identify the material and the rights involved without sending a private link or reuploading content. If someone is in immediate danger, contact local emergency services. This support channel is not monitored continuously.",
        ],
        [
          "Enforcement and appeals",
          "A safety reviewer can restrict sharing, stop new uploads, revoke invitations or end sessions. Use Appeal in Support to explain the issue and include a case reference if available. Keep your private request code secure. A report alone does not remove an album.",
        ],
        [
          "Accessible support",
          "If a control, video or document is difficult to use, choose Accessibility in Support. Describe your browser, the step that failed and the format you need. Avoid including personal photos or sensitive information.",
        ],
      ]}
    />
  );
}
