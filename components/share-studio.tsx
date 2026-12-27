"use client";
import { useRef, useState, useEffect, type CSSProperties } from "react";
import {
  Check,
  ArrowUpRight,
  Link2,
  X,
  Printer,
  Download,
  ChevronDown,
  Maximize2,
  Minimize2,
  FileImage,
  FileCode2,
} from "lucide-react";
import Link from "next/link";
import { site, base, brand } from "./data";
import { guestHref } from "./invitation";
import { type Album, type Media } from "./model";
import { Book, tint, Roll, coverItem } from "./print";
import { Lockup } from "./brand";
import { download } from "./store";
import { Export } from "./media";
import { QRArt, ShapeIcon, preferredShape, shapes, type Shape } from "./qr-art";

// Keep the full 480-unit square and its quiet zone. Give the signature its
// own space below the artwork. No external references may leave the page.
const width = 480,
  height = 532,
  scale = 6;
function signedCode(art: SVGSVGElement) {
  const code = art.cloneNode(true) as SVGSVGElement;
  const signature = art
    .parentElement!.querySelector<SVGSVGElement>(".lockup")!
    .cloneNode(true) as SVGSVGElement;
  for (const use of signature.querySelectorAll("use")) {
    const source = document.getElementById(use.href.baseVal.slice(1));
    if (!source) throw new Error("Missing logo outline");
    const outline = source.cloneNode(true) as SVGGElement;
    outline.removeAttribute("id");
    use.replaceWith(outline);
  }
  code.setAttribute("aria-label", brand + " " + art.getAttribute("aria-label"));
  code.setAttribute("viewBox", `0 0 ${width} ${height}`);
  code.setAttribute("width", String(width * scale));
  code.setAttribute("height", String(height * scale));
  code.querySelector("rect")!.setAttribute("height", String(height));
  signature.setAttribute("x", "165.25");
  signature.setAttribute("y", "480");
  signature.setAttribute("width", "149.5");
  signature.setAttribute("height", "32.5");
  signature.setAttribute("color", "#191918");
  code.append(signature);
  return new Blob([new XMLSerializer().serializeToString(code)], {
    type: "image/svg+xml;charset=utf-8",
  });
}

async function renderPng(svg: Blob) {
  const source = URL.createObjectURL(svg);
  try {
    const image = new Image();
    image.src = source;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = width * scale;
    canvas.height = height * scale;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error("No canvas");
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(Error("No image"))),
        "image/png",
      ),
    );
  } finally {
    URL.revokeObjectURL(source);
  }
}

export function Share({
  a,
  items,
  close,
}: {
  a: Album;
  items: Media[];
  close: () => void;
}) {
  const [view, mode] = useState(false),
    [shape, choose] = useState<Shape>(() => preferredShape(a.id, a.type));
  const [menu, options] = useState(false),
    [zoom, expand] = useState(false),
    [msg, announce] = useState(""),
    [saving, save] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null),
    image = useRef<SVGSVGElement>(null),
    fileMenu = useRef<HTMLDivElement>(null),
    menuButton = useRef<HTMLButtonElement>(null);
  const [host, sign] = useState("");
  const href = guestHref(a, view, host);
  const url =
    (typeof location === "undefined" ? site : location.origin + base) + href;
  const canScan = !view || !!a.sample;
  const action = view
    ? "Scan to view the gallery"
    : "Scan to share your photos";
  useEffect(() => {
    const d = dialog.current!;
    d.showModal();
    return () => d.close();
  }, []);
  useEffect(() => {
    if (!menu) return;
    const outside = (e: PointerEvent) => {
      if (!fileMenu.current?.contains(e.target as Node)) options(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [menu]);
  useEffect(() => {
    if (!msg || msg === "manual") return;
    const timer = setTimeout(() => announce(""), 2800);
    return () => clearTimeout(timer);
  }, [msg]);
  function dismiss() {
    if (menu) {
      options(false);
      menuButton.current?.focus();
      return;
    }
    if (zoom) {
      expand(false);
      return;
    }
    const d = dialog.current!;
    if (d.classList.contains("leaving")) return;
    d.classList.add("leaving");
    if (matchMedia("(prefers-reduced-motion:reduce)").matches) close();
    else setTimeout(close, 180);
  }
  function select(value: Shape) {
    choose(value);
    try {
      localStorage.setItem("oa-qr-" + a.id, value);
    } catch {}
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      announce("Link copied");
    } catch {
      announce("manual");
    }
  }
  async function exportCode(format: "svg" | "png") {
    if (!image.current || saving) return;
    const name =
      brand + "-" + shape + (view ? "-gallery" : "-collect") + "." + format;
    options(false);
    save(true);
    menuButton.current?.focus();
    try {
      const svg = signedCode(image.current);
      download(format === "svg" ? svg : await renderPng(svg), name);
      announce(format.toUpperCase() + " downloaded");
    } catch {
      announce("Could not save this code. Try the other format.");
    } finally {
      save(false);
    }
  }
  function selectMode(next: boolean) {
    mode(next);
    options(false);
    announce("");
  }
  const activeIndex = shapes.findIndex((s) => s.name === shape);
  return (
    <dialog
      ref={dialog}
      aria-label="Share album"
      className={
        "sharing" + (zoom ? " showCode" : "") + (canScan ? "" : " originals")
      }
      style={tint(a.cloth)}
      onCancel={(e) => {
        e.preventDefault();
        dismiss();
      }}
      onClick={(e) => {
        if (e.target === dialog.current) dismiss();
      }}
    >
      <div className="shareLayout">
        <section className="qrStage">
          {canScan ? (
            <button
              className="paperButton"
              aria-expanded={zoom}
              onClick={() => expand(!zoom)}
            >
              <span className="sr-only">
                {zoom ? "Shrink QR code" : "Enlarge QR code"}
              </span>
              <div className="sign">
                <h3
                  style={{
                    fontSize:
                      a.name.length > 48
                        ? "5.1cqw"
                        : a.name.length > 23
                          ? "6.3cqw"
                          : "8.2cqw",
                  }}
                >
                  {a.name}
                </h3>
                <QRArt
                  key={shape + view}
                  value={url}
                  shape={shape}
                  cloth={a.cloth}
                  artRef={image}
                />
                <b>{action}</b>
                <Lockup />
              </div>
              <span className="zoomHint">
                {zoom ? <Minimize2 /> : <Maximize2 />}
              </span>
            </button>
          ) : (
            <div className="mailBook">
              <Book a={a} item={coverItem(a, items)} />
            </div>
          )}
        </section>
        <section className="shareTools">
          <header>
            <h2>Share album</h2>
            <button
              className="icon quitShare"
              aria-label="Close"
              onClick={dismiss}
            >
              <X />
            </button>
          </header>
          <div className="intent" data-view={view}>
            <button aria-pressed={!view} onClick={() => selectMode(false)}>
              Collect photos
            </button>
            <button aria-pressed={view} onClick={() => selectMode(true)}>
              {a.sample ? "View only" : "Send originals"}
            </button>
          </div>
          {canScan ? (
            <div className="qrChoices">
              <div className="qrLabel">
                <h3>QR shape</h3>
                <button
                  onClick={() => window.print()}
                  className="printQR"
                  aria-label="Print sign"
                >
                  <Printer />
                  <Roll text="Print sign" />
                </button>
              </div>
              <div
                className="silhouettes"
                role="group"
                aria-label="QR shape"
                style={
                  {
                    "--column": activeIndex % 4,
                    "--row": Math.floor(activeIndex / 4),
                  } as CSSProperties
                }
              >
                {shapes.map(({ name }) => (
                  <button
                    type="button"
                    key={name}
                    aria-pressed={name === shape}
                    onClick={() => select(name)}
                  >
                    <ShapeIcon shape={name} />
                    <span>{name}</span>
                  </button>
                ))}
              </div>
              {!a.sample && (
                <label className="inviteSignature">
                  <span>Hosted by</span>
                  <input
                    value={host}
                    maxLength={36}
                    aria-label="Host name"
                    placeholder="Name on invite (optional)"
                    onChange={(e) => {
                      sign(e.target.value);
                      announce("");
                    }}
                  />
                </label>
              )}
              <p className="shareInfo" key={String(view)}>
                {view
                  ? "Guests can see the public sample photos. Files you added stay in this browser."
                  : a.uploadsPaused
                    ? "Guest uploads are paused in this browser. Reopen them in Manage uploads. Other devices can still send files manually."
                    : a.sample
                      ? "Try an upload in your browser. Files you add stay on this device."
                      : "Guests on other devices send files manually. The link includes the album title, cover style and optional host name."}
              </p>
              <div className="sendRow">
                <button className="pill solid" onClick={copy}>
                  {msg === "Link copied" ? (
                    <>
                      <Check />
                      Copied
                    </>
                  ) : (
                    <>
                      <Link2 />
                      <Roll text="Copy link" />
                    </>
                  )}
                </button>
                <div
                  ref={fileMenu}
                  className="fileMenu"
                  onBlur={(e) => {
                    if (
                      e.relatedTarget &&
                      !e.currentTarget.contains(e.relatedTarget as Node)
                    )
                      options(false);
                  }}
                >
                  <button
                    ref={menuButton}
                    className="pill outline"
                    disabled={saving}
                    aria-expanded={menu}
                    aria-controls={menu ? "qr-downloads" : undefined}
                    onClick={() => options(!menu)}
                  >
                    <Download />
                    {saving ? "Saving…" : "Save QR"}
                    <ChevronDown />
                  </button>
                  {menu && (
                    <div
                      id="qr-downloads"
                      role="group"
                      aria-label="Download QR code"
                    >
                      <button onClick={() => exportCode("png")}>
                        <FileImage />
                        PNG <small>{width * scale} px</small>
                      </button>
                      <button onClick={() => exportCode("svg")}>
                        <FileCode2 />
                        SVG <small>Vector</small>
                      </button>
                    </div>
                  )}
                </div>
              </div>
              {msg === "manual" ? (
                <input
                  aria-label="Guest link"
                  readOnly
                  value={url}
                  onFocus={(e) => e.target.select()}
                  onClick={(e) => e.currentTarget.select()}
                />
              ) : null}
              <footer>
                <Link href={href} onClick={close}>
                  <Roll text="Open guest page" />
                  <ArrowUpRight />
                </Link>
                <span role="status">
                  {msg === "manual" ? "Select and copy the link" : msg}
                </span>
              </footer>
            </div>
          ) : (
            <div className="sendArchive">
              <h3>{a.name}</h3>
              <p>
                Download the original files as a ZIP to share from this device.
                Anyone with the ZIP can keep a copy, including any location
                data.
              </p>
              {items.length ? (
                <Export items={items} name={a.name} />
              ) : (
                <small>Add photos or videos to send this album.</small>
              )}
            </div>
          )}
        </section>
      </div>
      <button
        className="icon exitZoom"
        aria-label="Back to sharing"
        onClick={() => expand(false)}
      >
        <X />
      </button>
    </dialog>
  );
}
