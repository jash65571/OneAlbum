import type { Metadata, Viewport } from "next";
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
import "./cloud.css";
import "./service.css";
import { Controller } from "@/components/ui";
import { name, icons, description, themes } from "@/components/seo";
import { Artwork } from "./artwork";
import { base, cloud, site } from "@/components/data";
export const viewport: Viewport = {
  themeColor: themes.map(({ media, tone }) => ({
    media,
    color: tone === "dark" ? "#111212" : "#f7f7f5",
  })),
};
export const metadata: Metadata = {
  applicationName: name,
  ...(cloud
    ? {
        verification: {
          google: process.env.ALBUMDAYS_GOOGLE_VERIFY,
          other: process.env.ALBUMDAYS_BING_VERIFY
            ? { "msvalidate.01": process.env.ALBUMDAYS_BING_VERIFY }
            : undefined,
        },
      }
    : {}),
  appleWebApp: { title: name, capable: true },
  title: {
    default: name + " · Shared photo albums",
    template: "%s · " + name,
  },
  description,
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {cloud && (
          <link
            rel="alternate"
            type="application/rss+xml"
            title="AlbumDays field notes"
            href={new URL("/field-notes.xml", site).href}
          />
        )}
        {/* Keep the icon links mounted across route and browser theme changes. */}
        {icons.map(({ url, rel, ...attributes }) => (
          <link key={url} rel={rel} href={url} {...attributes} />
        ))}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{document.documentElement.dataset.theme=localStorage.getItem('oa-theme')==='dark'?'dark':'light'}catch{}",
          }}
        />
      </head>
      <body
        style={
          {
            "--fibre": "url(" + base + "/fibre.svg)",
            "--library-sky": "url(" + base + "/prints/0.webp)",
          } as React.CSSProperties
        }
      >
        <Artwork />
        {children}
        <Controller />
      </body>
    </html>
  );
}
