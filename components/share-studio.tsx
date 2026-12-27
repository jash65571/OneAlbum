"use client";
import { cloud, invite } from "./data";
import { ownerApi } from "./cloud";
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
  const remote = cloud && !a.sample;
  type Invite = {
    upload: string;
    view: string;
    preview: string;
    expires: number;
    host: string;
    shape?: Shape;
  };
  const [previewOnly, protect] = useState(false),
    [days, setDays] = useState(90);
  const issueId = useRef(0);
  const [host, sign] = useState(a.host || ""),
    [link, setLink] = useState<Invite>(),
    [error, fail] = useState(""),
    [reset, ask] = useState(false);
  const [changed, dirty] = useState(0);
  const signatures = useRef(Promise.resolve()),
    last = useRef(0);
  function persist() {
    if (!remote || changed <= last.current) return signatures.current;
    last.current = changed;
    const next = signatures.current
      .then(async () => {
        await ownerApi("signature", { id: a.id, host, shape });
      })
      .catch(() => {
        if (last.current === changed) last.current--;
        announce("Could not sync the invitation. Try again.");
      });
    signatures.current = next;
    return next;
  }
  async function issue(replace = false, lifetime = days) {
    const request = ++issueId.current;
    announce("");
    options(false);
    fail("");
    ask(false);
    setLink(undefined);
    try {
      const next = await ownerApi<Invite>("invite", {
        id: a.id,
        reset: replace,
        days: lifetime,
      });
      if (request !== issueId.current) return;
      setLink(next);
      if (!replace && !changed) {
        sign(next.host);
        if (next.shape) choose(next.shape);
      }
    } catch {
      if (request === issueId.current)
        fail("Could not prepare the invitation.");
    }
  }
  useEffect(() => {
    if (remote) void issue();
  }, [a.id, remote]);
  useEffect(() => {
    if (!remote || !changed) return;
    const t = setTimeout(() => {
      void persist();
    }, 300);
    return () => clearTimeout(t);
  }, [changed, host, shape, remote, a.id]);
  const permission = view ? (previewOnly ? "preview" : "view") : "upload";
  const href = remote
    ? invite(a.id, permission) + "#access=" + (link?.[permission] || "")
    : guestHref(a, view, host);
  const url =
    (remote || typeof location === "undefined"
      ? site
      : location.origin + base) + href;
  const canScan = remote ? !!link : !view || !!a.sample;
  const action = view
    ? previewOnly
      ? "Scan to see previews"
      : "Scan to view the gallery"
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
    void persist();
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
    dirty((n) => n + 1);
    try {
      localStorage.setItem("oa-qr-" + a.id, value);
    } catch {}
  }
  async function copy() {
    void persist();
    try {
      await navigator.clipboard.writeText(url);
      announce("Link copied");
    } catch {
      announce("manual");
    }
  }
  async function exportCode(format: "svg" | "png") {
    if (!image.current || saving) return;
    void persist();
    const name =
      brand +
      "-" +
      shape +
      (view ? (previewOnly ? "-previews" : "-gallery") : "-collect") +
      "." +
      format;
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
              <Book
                a={a}
                item={coverItem(
                  a,
                  items.filter((m) => !m.held),
                )}
              />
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
              {a.sample || remote ? "View only" : "Send originals"}
            </button>
          </div>
          {remote && (
            <div className="linkPermissions">
              {view && (
                <label>
                  <span>Gallery access</span>
                  <select
                    aria-label="Gallery access"
                    value={previewOnly ? "preview" : "view"}
                    onChange={(e) => {
                      protect(e.target.value === "preview");
                      options(false);
                      announce("");
                      ask(false);
                    }}
                  >
                    <option value="view">Originals included</option>
                    <option value="preview">Previews only</option>
                  </select>
                </label>
              )}
              <label>
                <span>New link expires in</span>
                <select
                  aria-label="New link expires in"
                  value={days}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    setDays(next);
                    void issue(false, next);
                  }}
                >
                  {[1, 7, 30, 90].map((n) => (
                    <option key={n} value={n}>
                      {n} {n === 1 ? "day" : "days"}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
          {remote && !link ? (
            <div className="qrChoices" role="status">
              {error || "Preparing invitation…"}
              {error && <button onClick={() => issue()}>Retry</button>}
            </div>
          ) : canScan ? (
            <div className="qrChoices">
              <div className="qrLabel">
                <h3>QR shape</h3>
                <button
                  onClick={() => {
                    void persist();
                    window.print();
                  }}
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
                      dirty((n) => n + 1);
                      announce("");
                    }}
                  />
                </label>
              )}
              <p className="shareInfo" key={String(view)}>
                {remote
                  ? view
                    ? previewOnly
                      ? "Only smaller photos and video posters are shared. Guests can save what they see. Earlier links keep their access until reset."
                      : "Anyone with this link can view and download originals, including location data."
                    : "Guests can see your cover and send originals directly. They cannot browse the album."
                  : cloud
                    ? "Sample invitation. Open a personal album to collect uploads."
                    : view
                      ? "Guests can see the public sample photos. Files you added stay in this browser."
                      : a.uploadsPaused
                        ? "Guest uploads are paused in this browser. Reopen them in Manage uploads. Other devices can still send files manually."
                        : a.sample
                          ? "Try an upload in your browser. Files you add stay on this device."
                          : "Guests on other devices send files manually. The link includes the album title, cover style and optional host name."}
              </p>
              {remote && link && (
                <div className="row between flex-wrap">
                  <small>
                    Expires {new Date(link.expires).toLocaleDateString()}
                  </small>
                  {reset ? (
                    <>
                      <button className="newInvite" onClick={() => ask(false)}>
                        Cancel
                      </button>
                      <button className="newInvite" onClick={() => issue(true)}>
                        Revoke all links
                      </button>
                    </>
                  ) : (
                    <button className="newInvite" onClick={() => ask(true)}>
                      Reset guest links
                    </button>
                  )}
                </div>
              )}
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
                <a
                  href={base + href}
                  onClick={() => {
                    void persist();
                    close();
                  }}
                >
                  <Roll text="Open guest page" />
                  <ArrowUpRight />
                </a>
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
