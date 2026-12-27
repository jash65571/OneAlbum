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
  saveOriginal,
  refresh,
  archive,
  like,
  deleteFiles,
  notify,
  save,
} from "./store";
import { api, ownerApi } from "./cloud";
import { usePublicClip } from "./public-clip";
import { Dialog } from "./ui";
import { tint, Roll, useSource } from "./print";
import type { Finish } from "./colors";
export const Thumb = memo(function Thumb({ m }: { m: Media }) {
  const url = useSource(m.thumb);
  return (
    <>
      {m.failed && (
        <span className="originalOnly">
          <Picture />
          {m.name.split(".").at(-1)?.toUpperCase().slice(0, 8)} · Original
        </span>
      )}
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
  const network = (
    navigator as Navigator & {
      connection?: { saveData?: boolean; effectiveType?: string };
    }
  ).connection;
  const lighter = network?.saveData || /2g/.test(network?.effectiveType || "");
  const [url, set] = useState(
      m.url ||
        (m.remote &&
          m.remote +
            (kind(m) === "Video"
              ? m.playable
                ? "/playback"
                : "/original"
              : m.type === "image/gif" && !lighter
                ? "/original"
                : lighter
                  ? "/thumb"
                  : "/preview")),
    ),
    [ready, reveal] = useState(false),
    [error, setError] = useState(false);
  const thumb = useSource(!ready ? m.thumb : undefined);
  const recover = usePublicClip();
  const clip = useRef<HTMLVideoElement>(null);
  const resume = useRef<{ time: number; playing: boolean } | null>(null);
  const failedSource = useRef(new Set<string>());
  const copy = url?.endsWith("/playback");
  function switchSource(to: string) {
    if (!m.remote) return;
    const video = clip.current;
    if (video && !video.error)
      resume.current = { time: video.currentTime, playing: !video.paused };
    reveal(false);
    set(m.remote + to);
  }
  useEffect(() => {
    const el = clip.current;
    if (!el || !play) return;
    let active = true;
    el.muted = true;
    el.play().catch(() => {
      if (active && !(m.url && el.error)) stop();
    });
    return () => {
      active = false;
      el.pause();
    };
  }, [url, play, stop, m]);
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
  if (error || (m.failed && kind(m) !== "Video"))
    return (
      <p className="noProof">
        This device can’t show the preview. Save the original to open it in
        another app.
      </p>
    );
  return (
    <div className="mediaFrame">
      {thumb && <img className="frameProof" src={thumb} alt="" />}
      {url &&
        (kind(m) === "Video" ? (
          <video
            ref={clip}
            controls
            preload="metadata"
            playsInline
            poster={m.poster || thumb}
            aria-label={m.alt || m.name}
            src={url}
            onEnded={() => {
              if (play) advance();
            }}
            onLoadedMetadata={(e) => {
              const saved = resume.current;
              if (!saved) return;
              resume.current = null;
              e.currentTarget.currentTime = saved.time;
              if (saved.playing) void e.currentTarget.play().catch(() => {});
            }}
            onLoadedData={() => reveal(true)}
            onError={() => {
              failedSource.current.add(url);
              if (m.url && !m.remote) {
                recover(m.url, set, () => {
                  setError(true);
                  stop();
                });
                return;
              }
              const other = copy ? "/original" : "/playback";
              if (
                m.remote &&
                m.playable &&
                !failedSource.current.has(m.remote + other)
              ) {
                switchSource(other);
                return;
              }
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
            onError={() => {
              if (m.remote && url.endsWith("/preview"))
                set(m.remote + "/thumb");
              else setError(true);
            }}
          />
        ))}
      {m.remote &&
        m.playable &&
        kind(m) === "Video" &&
        failedSource.current.size === 0 && (
          <button
            className="qualityChoice"
            onClick={() => switchSource(copy ? "/original" : "/playback")}
            onTouchStart={(e) => e.stopPropagation()}
          >
            {copy ? "Play original" : "Use smaller video"}
          </button>
        )}
      {m.remote &&
        lighter &&
        kind(m) !== "Video" &&
        url?.endsWith("/thumb") && (
          <button
            className="qualityChoice"
            onClick={() => switchSource("/preview")}
          >
            Higher quality
          </button>
        )}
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
function Details({
  m,
  edit,
  close,
}: {
  m: Media;
  edit: boolean;
  close: () => void;
}) {
  const [note, change] = useState(m.note || ""),
    [status, tell] = useState(""),
    [busy, run] = useState(false);
  const [revision, setRevision] = useState(m.edits || 0);
  const info = m.info;
  async function task(repair: boolean) {
    tell("");
    run(true);
    try {
      if (repair) {
        const source = new File([await original(m)], m.name, { type: m.type });
        const p = await (await import("./previews")).previews(source);
        if (p.failed) {
          tell("This device couldn’t read that format. Try another browser.");
          return;
        }
        await api("me/files/" + m.id + "/repair", p.bytes, {
          "X-Thumb-Length": String(p.length),
          "X-Media-Info": encodeURIComponent(JSON.stringify(p.info)),
        });
      } else
        await ownerApi("details", {
          id: m.id,
          note: note.trim(),
          edits: revision,
        });
      setRevision((v) => v + 1);
      await refresh(true);
      tell(repair ? "Preview restored" : "Saved");
    } catch {
      tell("Couldn’t save. Refresh and try again.");
    } finally {
      run(false);
    }
  }
  return (
    <Dialog type="mediaDetails" title="File details" close={close} busy={busy}>
      <p>{m.name}</p>
      <dl>
        {[
          [
            "Original",
            m.type.split("/")[1].toUpperCase() + " · " + bytes(m.size),
          ],
          [
            "Dimensions",
            info?.width && info.height
              ? info.width + " × " + info.height
              : undefined,
          ],
          [
            "Duration",
            info?.seconds
              ? Math.round(info.seconds * 10) / 10 + " s"
              : undefined,
          ],
          ["Captured", info?.captured],
          ["Camera", info?.camera],
          ["Added by", m.by],
          ["Visibility", m.held ? "Private until approved" : undefined],
          ["Added", new Date(m.date).toLocaleDateString()],
          [
            "Backup",
            m.mirrored === undefined
              ? undefined
              : m.mirrored
                ? "Second copy saved"
                : "Waiting for copy",
          ],
        ].map(([label, v]) =>
          v ? (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{v}</dd>
            </div>
          ) : null,
        )}
      </dl>
      {edit && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void task(false);
          }}
        >
          <label>
            Private note
            <input
              type="text"
              value={note}
              placeholder="Add a searchable note"
              maxLength={400}
              onChange={(e) => {
                change(e.target.value);
                tell("");
              }}
            />
          </label>
          <button
            className="pill solid"
            disabled={busy || note.trim() === (m.note || "")}
          >
            Save note
          </button>
          {m.failed && (
            <button
              type="button"
              className="pill outline"
              disabled={busy}
              onClick={() => task(true)}
            >
              Rebuild preview
            </button>
          )}
        </form>
      )}
      <p role="status">{busy ? "Working…" : status}</p>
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
    [details, showDetails] = useState(false),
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
      if (details || confirm || e.target instanceof HTMLVideoElement) return;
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
  }, [play, confirm, current, items, details]);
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
          key={m.id + String(m.failed)}
          play={play && !confirm && !details}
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
          {m.remote && !m.previewOnly ? (
            <button
              className="openDetails"
              aria-label="File details"
              onClick={() => {
                playing(false);
                showDetails(true);
              }}
            >
              <b>{m.name}</b>
              <span>Details</span>
            </button>
          ) : (
            <b>{m.alt || m.name}</b>
          )}
          {!m.previewOnly && (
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
          )}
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
          {!m.previewOnly && (
            <button
              className="icon"
              aria-label="Download original"
              onClick={async () => {
                try {
                  await saveOriginal(m);
                } catch {
                  msg("Could not download the original");
                }
              }}
            >
              <Download />
              <span className="toolCaption">Save</span>
            </button>
          )}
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
      {details && (
        <Details m={m} edit={canEdit} close={() => showDetails(false)} />
      )}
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
