"use client";
import { useState, useRef, useEffect } from "react";

import { type Media, bytes, validate, same } from "./model";
import { Logo } from "./ui";
import { Gallery } from "./gallery";
import { Export, UploadForm, formats, Empty } from "./media";

import { useStore } from "./store";
import { Share2, ImagePlus, X, UserRoundPlus, PauseCircle } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { demos } from "./model";
import Link from "next/link";
export { Share } from "./share-studio";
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
          {!view && album?.uploadsPaused ? (
            <>
              <PauseCircle />
              <h1>{album.name}</h1>
              <p role="status">
                Guest uploads are paused. Ask the album owner to reopen them.
              </p>
            </>
          ) : !view && album ? (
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
