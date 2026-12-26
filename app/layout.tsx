import type { Metadata } from "next";
import "@fontsource-variable/inter";
import "./base.css";
import "./home.css";
import "./film.css";
import "./studio.css";
import "./reading.css";
import "./editor.css";
import "./library.css";
import "./colors.css";
import "./finder.css";
import "./sharing.css";
import "./gallery.css";
import "./sheets.css";
import "./owner.css";
import "./product.css";
import "./invitation.css";
import { Controller } from "@/components/ui";
import { site, base } from "@/components/data";
export const metadata: Metadata = {
  title: {
    default: "OneAlbum — Shared photo albums",
    template: "%s · OneAlbum",
  },
  description:
    "Share a QR invitation to collect guest photos and videos from weddings, trips and parties. Organize and export the originals from your browser.",
  alternates: { canonical: site + "/" },
  icons: { icon: base + "/mark.svg" },
  openGraph: {
    title: "OneAlbum — Every angle. One album.",
    description: "An album for the moments you share.",
    images: [site + "/photos/lake.webp"],
    url: site + "/",
  },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{document.documentElement.dataset.theme=localStorage.getItem('oa-theme')==='dark'?'dark':'light'}catch{}",
          }}
        />
      </head>
      <body>
        {children}
        <Controller />
      </body>
    </html>
  );
}
