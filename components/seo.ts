import type { Metadata } from "next";
import { base, site, kit, kitPath, brand as name } from "./data";

export { name };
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
    alt: name + " logo on a " + tone + " background",
  };
}

export const tabThemes = ["light", "dark"] as const;
export const themes = tabThemes.map((tone) => ({
  tone,
  media: "(prefers-color-scheme: " + tone + ")",
}));
// An unconditional ICO competes with the matching tab icon in some browsers.
export const icons = themes.flatMap(({ tone, media }) => [
  {
    rel: "icon",
    url: base + "/tab-icons/" + tone + ".png",
    sizes: "96x96",
    type: "image/png",
    media,
  },
  {
    rel: "apple-touch-icon",
    url: kit + "/favicon/" + tone + "-theme/apple-touch-icon.png",
    sizes: "180x180",
    type: "image/png",
    media,
  },
]);

export function meta(
  title: string,
  description: string,
  path: string,
): Metadata {
  const privatePage = ["guest", "library", "admin"].includes(path);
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
