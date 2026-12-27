import { Download, Plus } from "lucide-react";
import { base, kit } from "@/components/data";
import { Header, Footer } from "@/components/ui";
import { meta } from "@/components/seo";
import "./kit.css";

export const metadata = meta(
  "Brand kit",
  "Download the official AlbumDays logos, wordmarks and app icons for light and dark backgrounds. Includes SVG and PNG artwork up to 16K.",
  "brand-kit",
);

const variants = [
  ["logo", "Primary logo", [512, 1024, 2048]],
  ["navbar", "Compact logo", [512, 1024]],
  ["mark", "Symbol", [128, 256, 512, 1024]],
  ["wordmark", "Wordmark", [512, 1024]],
] as const;

function Asset({ path, children }: { path: string; children: string }) {
  const tone = path.includes("dark-theme")
    ? "dark"
    : path.includes("light-theme")
      ? "light"
      : "";
  const variant = variants.find(([id]) =>
    path.includes("albumdays-" + id + "-"),
  );
  const kind =
    variant?.[1] ||
    (path.includes("/favicon-") && children.endsWith("px") ? "Favicon" : "");
  const label = [
    children,
    kind && children !== kind ? kind : "",
    tone && "for " + tone + " backgrounds",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <a download href={kit + "/" + path} aria-label={label}>
      {children} <Download aria-hidden />
    </a>
  );
}

function Collection({ tone }: { tone: "light" | "dark" }) {
  const title = tone === "light" ? "Light backgrounds" : "Dark backgrounds";
  const theme = tone + "-theme";
  const icons = "favicon/" + theme + "/";
  const hd = "ultra-hd/" + theme + "/";
  return (
    <section aria-label={title}>
      <figure data-background={tone}>
        <img
          src={kit + "/svg/albumdays-logo-" + theme + ".svg"}
          alt={"AlbumDays on " + tone}
          width={468}
          height={132}
        />
      </figure>
      <h2>{title}</h2>
      {variants.map(([id, label, sizes]) => (
        <details key={id}>
          <summary>
            {label}
            <Plus />
          </summary>
          <div>
            <Asset path={"svg/albumdays-" + id + "-" + theme + ".svg"}>
              SVG
            </Asset>
            {sizes.map((w) => (
              <Asset
                key={w}
                path={"png/" + theme + "/albumdays-" + id + "-" + w + "w.png"}
              >
                {w + " px"}
              </Asset>
            ))}
            {(id === "logo" ? [4, 8, 16] : [4, 8]).map((k) => (
              <Asset
                key={k}
                path={hd + k + "K/albumdays-" + id + "-" + k * 1024 + "px.png"}
              >
                {k + "K"}
              </Asset>
            ))}
          </div>
        </details>
      ))}
      <details>
        <summary>
          App icons &amp; favicons
          <Plus />
        </summary>
        <div>
          <Asset path={icons + "app-icon.svg"}>App SVG</Asset>
          <Asset path={icons + "apple-touch-icon.png"}>Apple Touch</Asset>
          <Asset path={icons + "android-chrome-192x192.png"}>Android 192</Asset>
          <Asset path={icons + "android-chrome-512x512.png"}>Android 512</Asset>
          <Asset path={icons + "favicon.svg"}>Favicon SVG</Asset>
          <Asset path={icons + "favicon.ico"}>ICO</Asset>
          {[16, 32, 48, 64, 96].map((w) => (
            <Asset key={w} path={icons + "favicon-" + w + "x" + w + ".png"}>
              {w + " px"}
            </Asset>
          ))}
        </div>
      </details>
      <details>
        <summary>
          Widescreen artwork
          <Plus />
        </summary>
        <div>
          <Asset path={"previews/albumdays-" + theme + "-3840x2160.png"}>
            4K preview
          </Asset>
          <Asset path={hd + "UHD-4K/albumdays-transparent-3840x2160.png"}>
            Transparent 4K
          </Asset>
          <Asset path={hd + "UHD-8K/albumdays-transparent-7680x4320.png"}>
            Transparent 8K
          </Asset>
        </div>
      </details>
    </section>
  );
}

export default function BrandKit() {
  return (
    <>
      <Header />
      <main className="reading brandKit">
        <h1>
          Brand <em>kit.</em>
        </h1>
        <p>
          Choose the logo that fits your background, or download the full set
          with every size up to 16K.
        </p>
        <a
          className="pill solid"
          href={base + "/brand-kit/AlbumDays.zip"}
          download
        >
          <Download /> Download all
        </a>
        <div className="kitEditions">
          <Collection tone="light" />
          <Collection tone="dark" />
        </div>
        <section className="kitExtras">
          <h2>For the web</h2>
          <p>
            These SVGs inherit your text color when placed inline. The adaptive
            favicon follows the device theme.
          </p>
          <div>
            {variants.map(([id, label]) => (
              <Asset
                key={id}
                path={"svg/albumdays-" + id + "-currentColor.svg"}
              >
                {label}
              </Asset>
            ))}
            <Asset path="favicon/favicon-adaptive.svg">Adaptive favicon</Asset>
            <Asset path="AlbumDays-preview.png">Both themes in PNG</Asset>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
