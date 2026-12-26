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
  Plus,
  ImagePlus,
  X,
  Check,
  CircleAlert,
  Image as Picture,
  Images,
  Search,
  FileVideo,
  Share2,
} from "lucide-react";
import {
  type Media,
  type Album,
  kind,
  bytes,
  select,
  limit,
  validate,
  same,
} from "./model";
import {
  original,
  download,
  archive,
  like,
  useStore,
  remove,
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
        <img loading="lazy" src={m.url || url} alt={m.alt || m.name} />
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
}: {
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
            {busy ? "Deleting…" : "Delete"}
          </button>
        </div>
      </div>
    </Dialog>
  );
}
function Viewer({
  items,
  id,
  close,
  slideshow,
  origin,
  album,
  canEdit = true,
}: {
  items: Media[];
  id: string;
  close: () => void;
  slideshow: boolean;
  origin?: CSSProperties;
  album?: Album;
  canEdit?: boolean;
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
            {m.by}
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
          title="Delete this file?"
          body="The file will be removed from this browser. This can’t be undone."
          close={() => ask(false)}
          yes={async () => {
            await remove("media", m.id);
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
export function Gallery({
  items,
  album,
  readOnly = false,
  group = false,
}: {
  items: Media[];
  album?: Album;
  readOnly?: boolean;
  group?: boolean;
}) {
  const [q, query] = useState(""),
    [filter, setFilter] = useState("All"),
    [id, open] = useState(""),
    [slide, setSlide] = useState(false);
  const origin = useRef<CSSProperties | undefined>(undefined);
  const list = select(items, filter, q);
  const days: Record<string, Media[]> = {};
  for (const m of list) {
    const key = group
      ? new Date(m.date).toLocaleDateString("en-US", {
          day: "numeric",
          month: "long",
          year: "numeric",
        })
      : "all";
    (days[key] ??= []).push(m);
  }
  function show(m: Media, play = false, target?: HTMLElement) {
    const rect = target?.getBoundingClientRect();
    origin.current = rect
      ? ({
          "--frame":
            "inset(" +
            rect.top +
            "px " +
            (innerWidth - rect.right) +
            "px " +
            (innerHeight - rect.bottom) +
            "px " +
            rect.left +
            "px round 9px)",
          "--from-x": rect.left + rect.width / 2 - innerWidth / 2 + "px",
          "--from-y": rect.top + rect.height / 2 - innerHeight / 2 + "px",
          "--zoom": Math.min(
            1,
            Math.max(rect.width / innerWidth, rect.height / innerHeight) * 1.3,
          ),
        } as CSSProperties)
      : undefined;
    open(m.id);
    setSlide(play);
  }
  if (!items.length)
    return (
      <Empty
        title="Nothing here yet"
        desc="Photos and videos you add will appear here."
      />
    );
  return (
    <>
      <div className="galleryBar row between flex-wrap">
        <div className="row">
          <select
            aria-label="Filter media"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            {["All", "Photo", "Video", ...(readOnly ? [] : ["Favorites"])].map(
              (k) => (
                <option key={k} value={k}>
                  {k === "All"
                    ? "All media"
                    : k === "Photo" || k === "Video"
                      ? k + "s"
                      : k}
                </option>
              ),
            )}
          </select>
          <div className="search">
            <Search />
            <input
              aria-label="Search files"
              placeholder="File or contributor"
              value={q}
              onChange={(e) => query(e.target.value)}
            />
          </div>
        </div>
        <div className="row">
          {list.length > 1 && (
            <button
              className="pill outline"
              onClick={() => show(list[0], true)}
            >
              <Play />
              Slideshow
            </button>
          )}
          <Export
            items={list}
            name={album?.name || "OneAlbum"}
            short={list.length !== items.length}
          />
        </div>
      </div>
      {Object.entries(days).map(([key, entries]) => (
        <section key={key}>
          {group && <h3 className="groupTitle">{key}</h3>}
          <div
            className={
              "tiles " + (album && !q && filter === "All" ? "featured" : "")
            }
          >
            {entries.map((m) => (
              <div className="tile" key={m.id}>
                <button
                  className="mediaBtn"
                  onClick={(e) => show(m, false, e.currentTarget)}
                  aria-label={"Open " + (m.alt || m.name)}
                >
                  <Thumb m={m} />
                </button>
                {!readOnly && (
                  <button
                    aria-pressed={!!m.favorite}
                    className="icon fav"
                    onClick={() => like(m)}
                    aria-label={m.favorite ? "Remove favorite" : "Add favorite"}
                  >
                    <Heart fill={m.favorite ? "currentColor" : "none"} />
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      ))}
      {!list.length && (
        <Empty
          title="No matches"
          desc="Try another name or change the filter."
          icon={<Search />}
        >
          <button
            className="pill outline"
            onClick={() => {
              query("");
              setFilter("All");
            }}
          >
            Reset filters
          </button>
        </Empty>
      )}
      {id && !!list.length && (
        <Viewer
          key={id}
          items={list}
          id={id}
          slideshow={slide}
          origin={origin.current}
          close={() => open("")}
          album={!readOnly ? album : undefined}
          canEdit={!readOnly}
        />
      )}
    </>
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
  const { name, media } = useStore(),
    [by, author] = useState(guest ? "" : name),
    [files, set] = useState<File[]>(initial),
    [busy, run] = useState(false),
    [results, mark] = useState<string[]>([]),
    [done, finish] = useState(false);
  const input = useRef<HTMLInputElement>(null),
    [over, hover] = useState(false);
  const used = media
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
        <small>{bytes(used)} of 1 GB used · Saved in this browser only</small>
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
