"use client";
import {
  memo,
  useState,
  useRef,
  useEffect,
  useCallback,
  ReactNode,
} from "react";
import { type CSSProperties } from "react";
import {
  Play,
  Pause,
  ChevronLeft,
  ChevronRight,
  Download,
  Heart,
  Trash2,
  X,
  Check,
  Image as Picture,
  Images,
  Search,
} from "lucide-react";
import { type Media, type Album, kind, bytes } from "./model";
import {
  original,
  download,
  archive,
  like,
  deleteFiles,
  notify,
  save,
} from "./store";
import { Dialog } from "./ui";
import { tint, Roll, useSource } from "./print";
import type { Finish } from "./colors";
export const Thumb = memo(function Thumb({ m }: { m: Media }) {
  const url = useSource(m.thumb);
  return (
    <>
      {(m.url || url) && (
        <img
          draggable={false}
          loading="lazy"
          decoding="async"
          src={m.poster || m.url || url}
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
});
function Full({
  m: file,
  play,
  advance,
  stop,
}: {
  m: Media;
  play: boolean;
  advance: () => void;
  stop: () => void;
}) {
  // The parent keys each frame by immutable ID. Liking it shouldn't reload a video.
  const m = useRef(file).current;
  const [url, set] = useState(
      m.url ||
        (m.remote &&
          m.remote +
            (kind(m) === "Video" || m.type === "image/gif"
              ? "/original"
              : "/preview")),
    ),
    [ready, reveal] = useState(false),
    [error, setError] = useState(false);
  const thumb = useSource(!ready ? m.thumb : undefined);
  const clip = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = clip.current;
    if (!el || !play) return;
    let active = true;
    el.muted = true;
    el.play().catch(() => {
      if (active) stop();
    });
    return () => {
      active = false;
      el.pause();
    };
  }, [url, play, stop]);
  useEffect(() => {
    if (m.url || m.remote) return;
    let src = "",
      live = true;
    original(m)
      .then((blob) => {
        if (live) {
          src = URL.createObjectURL(blob);
          set(src);
        }
      })
      .catch(() => {
        if (live) {
          setError(true);
          stop();
        }
      });
    return () => {
      live = false;
      if (src) URL.revokeObjectURL(src);
    };
  }, [m, stop]);
  if (error)
    return <p>Can’t display this file. Download it to open on your device.</p>;
  return (
    <div className="mediaFrame">
      {thumb && <img className="frameProof" src={thumb} alt="" />}
      {url &&
        (kind(m) === "Video" ? (
          <video
            ref={clip}
            controls
            playsInline
            poster={m.poster || thumb}
            aria-label={m.alt || m.name}
            src={url}
            onEnded={() => {
              if (play) advance();
            }}
            onLoadedData={() => reveal(true)}
            onError={() => {
              setError(true);
              stop();
            }}
          />
        ) : (
          <img
            src={url}
            decoding="async"
            alt={m.alt || m.name}
            onLoad={() => reveal(true)}
            onError={() => setError(true)}
          />
        ))}
    </div>
  );
}
export function Confirm({
  title,
  body,
  close,
  yes,
  action = "Delete",
  art,
  cloth,
}: {
  action?: string;
  art?: ReactNode;
  cloth?: Finish;
  title: string;
  body: string;
  close: () => void;
  yes: () => Promise<void>;
}) {
  const [busy, set] = useState(false),
    [error, fail] = useState(false);
  return (
    <Dialog
      type="decisionSheet"
      title={title}
      close={close}
      busy={busy}
      style={tint(cloth ?? 1)}
      artwork={
        art ?? (
          <span className="discardMark">
            <Trash2 />
          </span>
        )
      }
    >
      <div className="decisionBody">
        <p>{body}</p>
        {error && (
          <p role="alert">Couldn’t delete this. Refresh and try again.</p>
        )}
        <div className="sheetActions">
          <button className="quietAction" data-dismiss-sheet disabled={busy}>
            Cancel
          </button>
          <button
            className="sheetAction permanent"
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
            <Trash2 />
            <Roll text={busy ? "Working…" : action} />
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
  canEdit = false,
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
    [confirm, ask] = useState<Media | null>(null),
    [message, msg] = useState(""),
    touch = useRef<{ x: number; y: number; time: number } | null>(null);
  const i = Math.max(
      0,
      items.findIndex((x) => x.id === current),
    ),
    m = items[i];
  const stopSlides = useCallback(() => playing(false), []);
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
    const t =
      play && !confirm && m && kind(m) !== "Video"
        ? setTimeout(() => move(1), 5000)
        : undefined;
    return () => {
      window.removeEventListener("keydown", key);
      clearTimeout(t);
    };
  }, [play, confirm, current, items]);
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
        onTouchStart={(e) => {
          if (
            e.touches.length !== 1 ||
            items.length < 2 ||
            e.target instanceof HTMLVideoElement ||
            (window.visualViewport?.scale ?? 1) > 1
          ) {
            touch.current = null;
            e.currentTarget.style.removeProperty("--pan");
            e.currentTarget.classList.remove("tracking");
            return;
          }
          const point = e.touches[0];
          touch.current = {
            x: point.clientX,
            y: point.clientY,
            time: e.timeStamp,
          };
        }}
        onTouchMove={(e) => {
          if (
            !touch.current ||
            e.touches.length !== 1 ||
            matchMedia("(prefers-reduced-motion: reduce)").matches
          )
            return;
          const dx = e.touches[0].clientX - touch.current.x;
          if (Math.abs(dx) < Math.abs(e.touches[0].clientY - touch.current.y))
            return;
          e.currentTarget.classList.add("tracking");
          e.currentTarget.style.setProperty("--pan", dx * 0.68 + "px");
        }}
        onTouchCancel={(e) => {
          touch.current = null;
          e.currentTarget.classList.remove("tracking");
          e.currentTarget.style.removeProperty("--pan");
        }}
        onTouchEnd={(e) => {
          e.currentTarget.classList.remove("tracking");
          e.currentTarget.style.removeProperty("--pan");
          const start = touch.current;
          touch.current = null;
          if (!start || e.touches.length) return;
          const d = start.x - e.changedTouches[0].clientX;
          const dy = start.y - e.changedTouches[0].clientY;
          const threshold = e.timeStamp - start.time < 230 ? 30 : 55;
          if (Math.abs(d) > threshold && Math.abs(d) > Math.abs(dy) * 1.2)
            move(d > 0 ? 1 : -1);
        }}
      >
        <Full
          m={m}
          key={m.id}
          play={play && !confirm}
          stop={stopSlides}
          advance={() => move(1)}
        />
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
              <span className="toolCaption">{play ? "Pause" : "Slides"}</span>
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
              <span className="toolCaption">
                {m.favorite ? "Saved" : "Favorite"}
              </span>
            </button>
          )}
          {canEdit && album && !album.sample && (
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
              <span className="toolCaption">Cover</span>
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
            <span className="toolCaption">Save</span>
          </button>
          {canEdit && !m.url && (
            <button
              className="icon"
              aria-label="Delete file"
              onClick={() => ask(m)}
            >
              <Trash2 />
              <span className="toolCaption">Trash</span>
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
          cloth={album?.cloth}
          art={
            <div className="singlePrint">
              <Thumb m={confirm} />
            </div>
          }
          action="Move to Trash"
          body={
            "This upload by " +
            confirm.by +
            " can be restored to its album from Trash."
          }
          close={() => ask(null)}
          yes={async () => {
            await deleteFiles([confirm]);
            ask(null);
            close();
          }}
        />
      )}
    </Dialog>
  );
}
export function Empty({
  heading: Heading = "h2",
  title,
  desc,
  children,
  icon = <Images />,
}: {
  heading?: "h1" | "h2";
  title: string;
  desc: string;
  children?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <div className="empty">
      <div className="emptyIcon">{icon}</div>
      <Heading className="emptyTitle">{title}</Heading>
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
export { UploadForm, formats } from "./upload";
