"use client";
import { useState, useRef, useEffect, ReactNode } from "react";
import { type CSSProperties } from "react";
import {
  Play,
  Pause,
  ChevronLeft,
  ChevronRight,
  Download,
  Heart,
  Trash2,
  Upload,
  ImagePlus,
  X,
  Check,
  CircleAlert,
  Image as Picture,
  Images,
  Search,
  FileVideo,
} from "lucide-react";
import { type Media, type Album, kind, bytes, validate, same } from "./model";
import {
  original,
  download,
  archive,
  like,
  useStore,
  deleteFiles,
  notify,
  save,
  addFile,
  refresh,
} from "./store";
import { Dialog } from "./ui";
export function Thumb({ m }: { m: Media }) {
  const [url, set] = useState("");
  useEffect(() => {
    if (!m.thumb) return;
    const src = URL.createObjectURL(m.thumb);
    set(src);
    return () => URL.revokeObjectURL(src);
  }, [m.thumb]);
  return (
    <>
      {(m.url || url) && (
        <img
          draggable={false}
          loading="lazy"
          src={m.url || url}
          alt={m.alt || m.name}
        />
      )}{" "}
      {kind(m) === "Video" && (
        <span className="playBadge">
          <Play fill="currentColor" />
        </span>
      )}
    </>
  );
}
function Full({ m }: { m: Media }) {
  const [url, set] = useState(m.url),
    [error, setError] = useState(false);
  useEffect(() => {
    if (m.url) return;
    let src = "",
      live = true;
    original(m)
      .then((blob) => {
        if (live) {
          src = URL.createObjectURL(blob);
          set(src);
        }
      })
      .catch(() => setError(true));
    return () => {
      live = false;
      if (src) URL.revokeObjectURL(src);
    };
  }, [m]);
  if (error)
    return <p>Can’t display this file. Download it to open on your device.</p>;
  if (!url) return <p>Loading…</p>;
  return kind(m) === "Video" ? (
    <video controls playsInline src={url} onError={() => setError(true)} />
  ) : (
    <img src={url} alt={m.alt || m.name} onError={() => setError(true)} />
  );
}
export function Confirm({
  title,
  body,
  close,
  yes,
  action = "Delete",
}: {
  action?: string;
  title: string;
  body: string;
  close: () => void;
  yes: () => Promise<void>;
}) {
  const [busy, set] = useState(false),
    [error, fail] = useState(false);
  return (
    <Dialog title={title} close={close} busy={busy}>
      <div className="form">
        <p>{body}</p>
        {error && (
          <p role="alert">Couldn’t delete this. Check your browser storage.</p>
        )}
        <div className="row justify-end">
          <button className="pill outline" onClick={close} disabled={busy}>
            Cancel
          </button>
          <button
            className="pill destructive"
            onClick={async () => {
              set(true);
              try {
                await yes();
              } catch {
                fail(true);
                set(false);
              }
            }}
            disabled={busy}
          >
            {busy ? "Working…" : action}
          </button>
        </div>
      </div>
    </Dialog>
  );
}
export function Viewer({
  items,
  id,
  close,
  slideshow,
  origin,
  album,
  canEdit = true,
  byPerson,
}: {
  items: Media[];
  id: string;
  close: () => void;
  slideshow: boolean;
  origin?: CSSProperties;
  album?: Album;
  canEdit?: boolean;
  byPerson: (person: string) => void;
}) {
  const [current, set] = useState(id),
    [direction, turn] = useState(0),
    [play, playing] = useState(slideshow),
    [confirm, ask] = useState(false),
    [message, msg] = useState(""),
    touch = useRef(0);
  const i = Math.max(
      0,
      items.findIndex((x) => x.id === current),
    ),
    m = items[i];
  function move(n: number) {
    turn(n);
    if (items.length) set(items[(i + n + items.length) % items.length].id);
    msg("");
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (confirm || e.target instanceof HTMLVideoElement) return;
      if (e.key === "ArrowRight") move(1);
      if (e.key === "ArrowLeft") move(-1);
    }
    window.addEventListener("keydown", key);
    const t = play && !confirm ? setTimeout(() => move(1), 5000) : undefined;
    return () => {
      window.removeEventListener("keydown", key);
      clearTimeout(t);
    };
  });
  if (!m) return null;
  return (
    <Dialog
      title={String(i + 1) + " / " + items.length}
      close={close}
      type="viewer"
      style={origin}
    >
      <div
        className="full"
        data-direction={direction}
        onTouchStart={(e) => (touch.current = e.touches[0].clientX)}
        onTouchEnd={(e) => {
          const d = touch.current - e.changedTouches[0].clientX;
          if (Math.abs(d) > 55) move(d > 0 ? 1 : -1);
        }}
      >
        <Full m={m} key={m.id} />
      </div>
      {items.length > 1 && (
        <>
          <button
            className="icon prev"
            aria-label="Previous file"
            onClick={() => move(-1)}
          >
            <ChevronLeft />
          </button>
          <button
            className="icon next"
            aria-label="Next file"
            onClick={() => move(1)}
          >
            <ChevronRight />
          </button>
        </>
      )}
      <div className="viewerBar row between">
        <div key={m.id}>
          <b>{m.alt || m.name}</b>
          <span>
            <button
              className="viewerCredit"
              title={"Show files by " + m.by}
              onClick={() => {
                close();
                byPerson(m.by);
              }}
            >
              {m.by}
              <Search />
            </button>
            {!!m.size && " · " + bytes(m.size)}
          </span>
        </div>
        <div className="row">
          {items.length > 1 && (
            <button
              className="icon"
              aria-label={play ? "Pause slideshow" : "Play slideshow"}
              onClick={() => playing(!play)}
            >
              {play ? <Pause /> : <Play />}
            </button>
          )}
          {canEdit && (
            <button
              className="icon"
              aria-label="Favorite"
              aria-pressed={!!m.favorite}
              onClick={() => like(m)}
            >
              <Heart fill={m.favorite ? "currentColor" : "none"} />
            </button>
          )}
          {album && !album.sample && (
            <button
              className="icon"
              title="Set as cover"
              aria-label="Set as cover"
              onClick={async () => {
                try {
                  await save("albums", { ...album, cover: m.id });
                  msg("Album cover updated");
                } catch {
                  msg("Could not update the cover");
                }
              }}
            >
              <Picture />
            </button>
          )}
          <button
            className="icon"
            aria-label="Download original"
            onClick={async () => {
              try {
                download(await original(m), m.name);
              } catch {
                msg("Could not download the original");
              }
            }}
          >
            <Download />
          </button>
          {canEdit && !m.url && (
            <button
              className="icon"
              aria-label="Delete file"
              onClick={() => ask(true)}
            >
              <Trash2 />
            </button>
          )}
        </div>
      </div>
      {message && (
        <span role="status" className="viewerMsg">
          {message}
        </span>
      )}
      {confirm && (
        <Confirm
          title="Move this file to Trash?"
          action="Move to Trash"
          body="You can restore this file to its album from Trash."
          close={() => ask(false)}
          yes={async () => {
            await deleteFiles([m]);
            ask(false);
            close();
          }}
        />
      )}
    </Dialog>
  );
}
export function Empty({
  title,
  desc,
  children,
  icon = <Images />,
}: {
  title: string;
  desc: string;
  children?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <div className="empty">
      <div className="emptyIcon">{icon}</div>
      <h3>{title}</h3>
      <p>{desc}</p>
      {children}
    </div>
  );
}
export function Export({
  items,
  name,
  short = false,
}: {
  items: Media[];
  name: string;
  short?: boolean;
}) {
  const [n, set] = useState(-1);
  return (
    <button
      disabled={n >= 0 || !items.length}
      className="pill outline"
      onClick={async () => {
        set(0);
        try {
          await archive(items, name, set);
          notify("ZIP ready. Check your downloads.");
        } catch {
          notify("Export failed. Try downloading individual files.");
        } finally {
          set(-1);
        }
      }}
    >
      <Download />
      {n < 0 ? (short ? "Save ZIP" : "Download all") : n + " / " + items.length}
    </button>
  );
}
export const formats =
  "image/jpeg,image/png,image/webp,image/avif,image/gif,video/mp4,video/webm,video/quicktime";
export function UploadForm({
  album,
  close,
  initial = [],
  guest = false,
}: {
  album: Album;
  close: () => void;
  initial?: File[];
  guest?: boolean;
}) {
  const { name, media, trash } = useStore(),
    [by, author] = useState(guest ? "" : name),
    [files, set] = useState<File[]>(initial),
    [busy, run] = useState(false),
    [results, mark] = useState<string[]>([]),
    [done, finish] = useState(false);
  const input = useRef<HTMLInputElement>(null),
    [over, hover] = useState(false);
  const used = [...media, ...trash]
    .filter((m) => m.album === album.id)
    .reduce((n, m) => n + m.size, 0);
  async function submit() {
    run(true);
    const out: string[] = [];
    for (const file of files) {
      try {
        await addFile(file, album.id, by.trim() || (guest ? "Guest" : "Me"));
        out.push("Added");
      } catch (e) {
        out.push(
          e instanceof DOMException
            ? "Storage unavailable or full"
            : e instanceof Error
              ? e.message
              : "Could not save file",
        );
      }
      mark([...out]);
    }
    await refresh(true);
    finish(true);
    run(false);
  }
  return (
    <Dialog
      title={
        done
          ? "Added " +
            results.filter((x) => x === "Added").length +
            " of " +
            files.length
          : "Add photos & videos"
      }
      close={close}
      busy={busy}
    >
      <div className="form">
        {!done && (
          <>
            <label>
              Your name <small>Optional</small>
              <input
                disabled={busy}
                maxLength={60}
                placeholder={guest ? "Guest" : "Me"}
                value={by}
                onChange={(e) => author(e.target.value)}
              />
            </label>
            <input
              hidden
              type="file"
              accept={formats}
              multiple
              ref={input}
              onChange={(e) => {
                set([...files, ...Array.from(e.target.files || [])]);
                e.target.value = "";
              }}
            />
            <button
              disabled={busy}
              className={"drop " + (over ? "over" : "")}
              onDragOver={(e) => {
                e.preventDefault();
                hover(true);
              }}
              onDragLeave={() => hover(false)}
              onDrop={(e) => {
                e.preventDefault();
                hover(false);
                if (!busy) set([...files, ...Array.from(e.dataTransfer.files)]);
              }}
              onClick={() => input.current?.click()}
            >
              <ImagePlus />
              {files.length
                ? "Choose more files"
                : "Choose files or drop them here"}
              <small>JPG, PNG, WebP, AVIF, GIF, MP4, MOV, WebM</small>
            </button>
          </>
        )}
        {!!files.length && (
          <div className="fileList">
            {files.map((f, i) => (
              <div className="row" key={i}>
                {f.type.startsWith("video") ? <FileVideo /> : <Picture />}
                <span>
                  {f.name}
                  <small
                    className={
                      results[i] && results[i] !== "Added" ? "danger" : ""
                    }
                  >
                    {results[i] || bytes(f.size)}
                  </small>
                </span>
                {results[i] === "Added" ? (
                  <Check />
                ) : results[i] ? (
                  <CircleAlert />
                ) : (
                  !busy && (
                    <button
                      className="icon"
                      aria-label="Remove from queue"
                      onClick={() => set(files.filter((_, j) => j !== i))}
                    >
                      <X />
                    </button>
                  )
                )}
              </div>
            ))}
          </div>
        )}
        <small>
          {bytes(used)} of 1 GB used, including Trash · This browser only
        </small>
        <button
          className="pill solid"
          disabled={busy || !files.length}
          onClick={done ? close : submit}
        >
          {done
            ? "Done"
            : busy
              ? "Adding " + results.length + " of " + files.length
              : "Add to album"}
          {done ? <Check /> : <Upload />}
        </button>
      </div>
    </Dialog>
  );
}
