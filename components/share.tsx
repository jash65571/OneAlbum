"use client";
import { Report } from "./cases";
import { cloud } from "./data";
import { useState, useRef, useEffect } from "react";

import { type Media, bytes, typedFile, validate, same } from "./model";
import { Logo } from "./ui";
import { Gallery } from "./gallery";
import { Export, UploadForm, formats, Empty } from "./media";

import { useStore, refresh } from "./store";
import { Share2, ImagePlus, X, ArrowRight, PauseCircle } from "lucide-react";
import { Book, tint, coverItem } from "./print";
import { readInvite } from "./invitation";
import { samples, detail } from "./data";
import { useSearchParams } from "next/navigation";
import { demos, examples } from "./model";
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
      for (const f of incoming.map(typedFile)) {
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
        className="pill solid"
        disabled={busy}
        onClick={() => input.current?.click()}
      >
        <ImagePlus />
        {busy ? "Checking…" : "Choose photos & videos"}
      </button>
      <small>
        Send the files to your host by share menu or ZIP. Files aren’t sent
        automatically.
      </small>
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
    previewOnly = cloud && params.get("mode") === "preview",
    view = previewOnly || params.get("mode") === "view";
  const { albums, media, ready, error, syncIssue } = useStore();
  const album = [...albums, ...demos].find((a) => a.id === id);
  const [hash, setHash] = useState<string | null>(null),
    [add, open] = useState(false);
  useEffect(() => {
    const read = () => {
      setHash(location.hash);
      open(false);
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, [params]);
  const invitation = readInvite(hash || "", params.get("book"));
  const sample = samples.find((a) => a.id === id);
  const host = sample?.host || album?.host || (!cloud ? invitation.host : "");
  const book =
    album ??
    (!cloud && id && /^[\da-f-]{36}$/.test(id) && invitation.name
      ? {
          id,
          name: invitation.name,
          cloth: invitation.cloth,
          print: invitation.print,
          date: "",
          type: "Everyday",
        }
      : undefined);
  return (
    <main
      className={"guest" + (book && !view ? " invited" : "")}
      style={tint(book?.cloth)}
    >
      <Logo />
      {cloud && syncIssue && (
        <div role="alert" className="syncIssue">
          {syncIssue}{" "}
          <button className="underline" onClick={() => refresh()}>Retry</button>
        </div>
      )}
      {!ready || hash === null ? (
        <p>Opening…</p>
      ) : view && album && (cloud || album.sample) ? (
        <div className="guestGallery">
          <h1>{album.name}</h1>
          {previewOnly && (
            <p className="previewGuidance">
              Photo previews and video posters only. The host has kept the
              originals private.
            </p>
          )}
          <Gallery
            key={id + ":" + params.get("mode")}
            previewOnly={previewOnly}
            readOnly
            items={media.filter((m) => m.album === id && (cloud || !!m.url))}
            album={album}
          />
        </div>
      ) : book && !view ? (
        <section className="welcomeSpread" key={book.id}>
          <div className="welcomeBook" aria-hidden="true">
            <Book
              a={book}
              item={
                sample
                  ? coverItem(book, examples)
                  : cloud
                    ? coverItem(book, media)
                    : undefined
              }
            />
          </div>
          <div className="welcomeText">
            <div className="welcomeBy">
              {host ? (
                <>
                  Hosted by <bdi>{host}</bdi>
                </>
              ) : (
                "You’re invited"
              )}
            </div>
            <h1>{book.name}</h1>
            {album?.uploadsPaused ? (
              <p role="status">
                <PauseCircle />
                Guest uploads are paused. Ask the album owner to reopen them.
              </p>
            ) : (
              <>
                <p>
                  {sample?.welcome ||
                    "Thanks for being here. We’d love to see the day through your eyes."}
                </p>
                {album && !(cloud && sample) ? (
                  <>
                    <button className="pill solid" onClick={() => open(true)}>
                      <ImagePlus />
                      Add photos & videos
                    </button>
                    <small>
                      {cloud
                        ? "The host will receive your original files, including embedded location data."
                        : sample
                          ? "Sample album · Your additions stay in this browser."
                          : "Only files you choose are added to this browser."}
                    </small>
                    {sample && (
                      <Link className="row" href={detail(album.id)}>
                        Open sample album <ArrowRight />
                      </Link>
                    )}
                    {add && (
                      <UploadForm
                        guest
                        album={album}
                        close={() => open(false)}
                      />
                    )}
                  </>
                ) : cloud ? (
                  <Link className="pill solid" href={detail(book.id)}>
                    Open sample album <ArrowRight />
                  </Link>
                ) : (
                  <SendBack key={hash} title={book.name} />
                )}
              </>
            )}
          </div>
        </section>
      ) : (
        <section className="guestBox">
          <Empty
            heading="h1"
            title="Album unavailable"
            desc={
              cloud
                ? error || "Ask your host for a new invitation."
                : "Check the link with your host or open this album in the browser that created it."
            }
          >
            {cloud && error && (
              <button className="pill outline" onClick={() => refresh()}>
                Retry
              </button>
            )}
            <Link href="/" className="pill solid">
              Home
            </Link>
          </Empty>
        </section>
      )}
      {cloud && album && !sample && ready && <Report />}
    </main>
  );
}
