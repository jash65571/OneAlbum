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
import { name, icons, description } from "@/components/seo";
export const metadata: Metadata = {
  applicationName: name,
  appleWebApp: { title: name, capable: true },
  title: {
    default: "AlbumDays — Shared photo albums",
    template: "%s · AlbumDays",
  },
  description,
  icons,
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
