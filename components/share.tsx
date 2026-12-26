"use client";
import { useState, useRef, useEffect } from "react";
import { QRCodeSVG } from "qrcode.react";
import { type Album, type Media, bytes, validate, same } from "./model";
import { Dialog, Logo } from "./ui";
import { Export, Gallery, UploadForm, formats, Empty } from "./media";
import { invite, site, base } from "./data";
import { download, useStore, notify } from "./store";
import {
  Link2,
  Printer,
  Download,
  Share2,
  ImagePlus,
  X,
  Check,
  ArrowUpRight,
  UserRoundPlus,
} from "lucide-react";
import { useSearchParams } from "next/navigation";
import { demos } from "./model";
import Link from "next/link";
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
    [msg, set] = useState(""),
    ref = useRef<HTMLDivElement>(null);
  const href =
    invite(a.id, view ? "view" : "upload") +
    (a.sample ? "" : "#" + encodeURIComponent(a.name));
  const url =
    (typeof location === "undefined" ? site : location.origin + base) + href;
  const canView = !!a.sample;
  const qr = () => ref.current?.querySelector("svg")!;
  function qrDownload() {
    const s = qr().cloneNode(true) as SVGElement;
    s.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    download(
      new Blob([new XMLSerializer().serializeToString(s)], {
        type: "image/svg+xml",
      }),
      "OneAlbum-QR.svg",
    );
  }
  return (
    <Dialog title="Share album" close={close} type="sharing">
      <div className="form">
        <div className="switch">
          <button
            aria-pressed={!view}
            onClick={() => {
              mode(false);
              set("");
            }}
          >
            Collect photos
          </button>
          <button
            aria-pressed={view}
            onClick={() => {
              mode(true);
              set("");
            }}
          >
            {a.sample ? "View only" : "Send originals"}
          </button>
        </div>
        {!view || canView ? (
          <>
            <div className="sign" ref={ref}>
              <h3>{a.name}</h3>
              <QRCodeSVG size={176} marginSize={4} level="M" value={url} />
              <b>
                {view
                  ? "Scan to view the gallery"
                  : "Scan to share your photos"}
              </b>
              <small>OneAlbum</small>
            </div>
            <p className="muted">
              {view
                ? "This link shows the public example photos only. Files added on this device stay here."
                : "On this device guests can add files directly. On other devices they send files back manually. The link includes the album name."}
            </p>
            <div className="row shareBtns">
              <button
                className="pill solid"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(url);
                    set("Link copied");
                  } catch {
                    set(url);
                  }
                }}
              >
                <Link2 />
                Copy link
              </button>
              <button className="pill outline" onClick={qrDownload}>
                <Download />
                QR
              </button>
              <button
                className="icon ghost"
                aria-label="Print sign"
                title="Print sign"
                onClick={() => window.print()}
              >
                <Printer />
              </button>
            </div>
            {msg && (
              <div className="shareMessage" role="status">
                {msg}
              </div>
            )}
            <Link className="row justify-center" href={href} onClick={close}>
              Open guest page <ArrowUpRight />
            </Link>
          </>
        ) : (
          <>
            <p>
              Only this browser holds your album. Download the originals and
              share the ZIP with people you trust. Anyone who receives it can
              keep a copy, including embedded location data.
            </p>
            {items.length ? (
              <Export items={items} name={a.name} />
            ) : (
              <small>Add photos or videos to send an album.</small>
            )}
          </>
        )}
      </div>
    </Dialog>
  );
}
function SendBack({ title }: { title: string }) {
  const [files, set] = useState<File[]>([]),
    [err, fail] = useState(""),
    [busy, run] = useState(false),
    input = useRef<HTMLInputElement>(null);
  const [items, update] = useState<Media[]>([]);
  useEffect(() => {
    const list = files.map((f, i) => ({
      id: String(i),
      url: URL.createObjectURL(f),
      name: f.name,
      type: f.type,
      size: f.size,
      date: f.lastModified,
      by: "Guest",
      album: "send",
    }));
    update(list);
    return () => list.forEach((m) => URL.revokeObjectURL(m.url));
  }, [files]);
  async function choose(incoming: File[]) {
    const next = [...files];
    run(true);
    fail("");
    try {
      for (const f of incoming) {
        validate(
          f,
          next.reduce((n, file) => n + file.size, 0),
        );
        for (const other of next)
          if (await same(f, other)) throw Error("Duplicate skipped");
        next.push(f);
      }
    } catch (e) {
      fail(e instanceof Error ? e.message : "Could not add files");
    }
    set(next);
    run(false);
  }
  const share = files.length && navigator.canShare?.({ files });
  return (
    <div className="form">
      <h1>{title}</h1>
      <p>
        Pick your photos and videos, then send them to the host. Files aren’t
        sent automatically.
      </p>
      <input
        hidden
        type="file"
        multiple
        ref={input}
        accept={formats}
        onChange={(e) => {
          choose(Array.from(e.target.files || []));
          e.target.value = "";
        }}
      />
      <button
        className="drop"
        disabled={busy}
        onClick={() => input.current?.click()}
      >
        <ImagePlus />
        {busy ? "Checking…" : "Choose photos & videos"}
      </button>
      {err && <p role="alert">{err}</p>}
      {!!files.length && (
        <>
          <div className="fileList">
            {files.map((f, i) => (
              <div className="row" key={i}>
                <span>
                  {f.name}
                  <small>{bytes(f.size)}</small>
                </span>
                <button
                  className="icon"
                  disabled={busy}
                  aria-label="Remove"
                  onClick={() => set(files.filter((_, j) => j !== i))}
                >
                  <X />
                </button>
              </div>
            ))}
          </div>
          {!!share && (
            <button
              className="pill solid"
              disabled={busy}
              onClick={async () => {
                try {
                  await navigator.share({ files, title });
                } catch (e) {
                  if ((e as Error).name !== "AbortError")
                    fail("Sharing unavailable. Send the ZIP instead.");
                }
              }}
            >
              <Share2 />
              Share files
            </button>
          )}
          <Export items={items} name={title} short />
          <small>
            Send the ZIP to your host using your usual messaging app. Original
            files may include location details.
          </small>
        </>
      )}
    </div>
  );
}
export function Guest() {
  const params = useSearchParams(),
    id = params.get("album"),
    view = params.get("mode") === "view";
  const { albums, media, ready } = useStore();
  const album = [...albums, ...demos].find((a) => a.id === id);
  const [name, setName] = useState(""),
    [add, open] = useState(false);
  useEffect(() => {
    try {
      setName(decodeURIComponent(location.hash.slice(1)).slice(0, 80));
    } catch {}
  }, []);
  return (
    <main className="guest">
      <Logo />
      {!ready ? (
        <p>Opening…</p>
      ) : view && album?.sample ? (
        <div className="guestGallery">
          <h1>{album.name}</h1>
          <Gallery
            readOnly
            items={media.filter((m) => m.album === id && !!m.url)}
            album={album}
          />
        </div>
      ) : (
        <section className="guestBox">
          {!view && album ? (
            <>
              <UserRoundPlus />
              <h1>{album.name}</h1>
              <p>
                Add your favorite moments to this album. Only the files you
                choose will be saved in this browser.
              </p>
              <button className="pill solid" onClick={() => open(true)}>
                <ImagePlus />
                Add photos & videos
              </button>
              {add && (
                <UploadForm guest album={album} close={() => open(false)} />
              )}
            </>
          ) : !view && name && id && /^[\da-f-]{36}$/.test(id) ? (
            <SendBack title={name} />
          ) : (
            <Empty
              title="Album unavailable"
              desc="Check the link with your host or open this album in the browser that created it."
            >
              <Link href="/" className="pill solid">
                Home
              </Link>
            </Empty>
          )}
        </section>
      )}
    </main>
  );
}
