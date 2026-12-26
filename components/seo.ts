import type { Metadata } from "next";
import { base, site, kit, kitPath } from "./data";

export const name = "AlbumDays";
export const description =
  "Share a QR invitation to collect guest photos and videos from weddings, trips and parties. Organize and export the originals from your browser.";
export const brandLogo =
  site + kitPath + "/png/light-theme/albumdays-logo-2048w.png";
export const appIcon =
  site + kitPath + "/favicon/light-theme/android-chrome-512x512.png";

export function preview(dark = false) {
  const tone = dark ? "dark" : "light";
  return {
    url:
      site + kitPath + "/previews/albumdays-" + tone + "-theme-3840x2160.png",
    type: "image/png",
    width: 3840,
    height: 2160,
    alt: "AlbumDays — Shared photo and video albums",
  };
}

export const tabThemes = ["light", "dark"] as const;
const themes = tabThemes.map((tone) => ({
  tone,
  media: "(prefers-color-scheme: " + tone + ")",
}));
export const icons: Metadata["icons"] = {
  // Use distinct URLs so the browser can switch its cached tab icon independently
  // of the in-page theme. An unconditional ICO competes with the matching icon.
  icon: themes.map(({ tone, media }) => ({
    url: base + "/tab-icons/" + tone + ".png",
    sizes: "96x96",
    type: "image/png",
    media,
  })),
  apple: themes.map(({ tone, media }) => ({
    url: kit + "/favicon/" + tone + "-theme/apple-touch-icon.png",
    sizes: "180x180",
    type: "image/png",
    media,
  })),
};

export function meta(
  title: string,
  description: string,
  path: string,
): Metadata {
  const privatePage = path === "guest" || path === "library";
  const url = site + "/" + (path ? path + "/" : "");
  const headline = path ? title + " · " + name : title;
  // Cards for invitations never include a host, event title or private photograph.
  const images = [preview(privatePage)];
  return {
    title: path ? title : { absolute: title },
    description,
    alternates: { canonical: privatePage ? null : url },
    robots: privatePage
      ? { index: false, follow: false }
      : { "max-image-preview": "large" },
    openGraph: {
      type: "website",
      siteName: name,
      title: headline,
      description,
      url,
      images,
    },
    twitter: {
      card: "summary_large_image",
      title: headline,
      description,
      images,
    },
  };
}
