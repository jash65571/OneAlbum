"use client";
import { cloud, base } from "./data";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpRight,
  Check,
  CircleAlert,
  FileVideo,
  ImagePlus,
  Plus,
  X,
  PenLine,
  UserRound,
  Upload,
  Monitor,
  Pause,
  Play,
  FileImage,
} from "lucide-react";
import {
  type Album,
  type Media,
  bytes,
  limit,
  typedFile,
  copyPhoto,
} from "./model";
import { useStore, addFile, refresh } from "./store";
import { Dialog } from "./ui";
import { Book, coverItem, Roll, tint, useSource } from "./print";

export const formats =
  "image/jpeg,image/png,image/webp,image/avif,image/gif,video/mp4,video/webm,video/quicktime" +
  (cloud
    ? ",.heic,.heif,.hif,.arw,.dng,.cr2,.cr3,.nef,.nrw,.orf,.rw2,.raf,.pef,.srw,.mkv,.m4v,image/bmp,.jfif"
    : "");

function Preview({ file }: { file: File }) {
  const image =
    file.type.startsWith("image/") && formats.split(",").includes(file.type);
  const [retry, setRetry] = useState<File>();
  const src = useSource(image ? (retry ?? file) : undefined);
  const [bad, fail] = useState(false);
  if (!image || bad)
    return file.type.startsWith("video/") ? (
      <FileVideo />
    ) : file.type.startsWith("image/") ? (
      <FileImage />
    ) : (
      <CircleAlert />
    );
  return src ? (
    <img
      alt=""
      draggable={false}
      loading="lazy"
      src={src}
      onError={() => {
        if (retry) fail(true);
        else copyPhoto(file).then(setRetry, () => fail(true));
      }}
    />
  ) : null;
}
function Snapshot({ m, file }: { m?: Media; file?: File }) {
  const src = useSource(!file ? m?.thumb : undefined);
  if (file) return <Preview file={file} />;
  if (src || m?.url)
    return <img alt="" draggable={false} src={src || m?.poster || m?.url} />;
  return (
    <svg
      className="starterPrint"
      viewBox="0 0 100 120"
      preserveAspectRatio="none"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M0 0H100V120H0Z" opacity=".16" />
      <circle cx="22" cy="20" r="11" fill="#fff9dc" />
      <path d="M0 44L33 23L52 43L83 12L100 31V120H0Z" opacity=".42" />
      <path d="M0 38L22 58L50 32L77 47L100 34V120H0Z" opacity=".8" />
      <path d="M0 60Q18 45 50 59T100 57V120H0Z" fill="#fff8dd" opacity=".7" />
      <path d="M0 68L76 59L18 80L100 63V120H0Z" opacity=".66" />
    </svg>
  );
}
type Entry = { id: number; file: File };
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
  const { name, media, trash } = useStore();
  const [by, author] = useState(guest ? "" : name);
  const [queue, set] = useState<Entry[]>(() =>
    initial.map((file, id) => ({ file: typedFile(file), id })),
  );
  const serial = useRef(initial.length);
  const [updates, update] = useState<
    Record<number, { percent: number; step: string }>
  >({});
  const [limitRows, showRows] = useState(50);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const [results, mark] = useState<string[]>([]);
  const [phase, stage] = useState<"choose" | "adding" | "done" | "paused">(
    "choose",
  );
  const input = useRef<HTMLInputElement>(null);
  const { used, items } = useMemo(() => {
    const items = media.filter((m) => m.album === album.id);
    const used = [
      ...items,
      ...trash.filter((m) => m.album === album.id),
    ].reduce((n, m) => n + m.size, 0);
    return { used, items };
  }, [album.id, media, trash]);
  // The upload invitation never previews the owner's private files.
  const visible = guest ? items.filter((m) => m.url) : items;
  const cover = coverItem(album, visible);
  const prints = visible.filter((m) => m.id !== cover?.id);
  const busy = phase === "adding",
    done = phase === "done";
  const count = queue.length,
    total = queue.reduce((n, e) => n + e.file.size, 0);
  const saved = (r: string) => r === "Added" || r?.startsWith("Original saved");
  const succeeded = results.filter(saved).length,
    finished = results.filter(Boolean).length;
  const completed = queue.reduce(
    (n, e, i) =>
      n +
      (results[i] ? 1 : (updates[i]?.percent || 0) / 100) *
        Math.max(1, e.file.size),
    0,
  );
  const paused = phase === "paused";
  const choose = () => input.current?.click();
  function append(files: File[]) {
    const entries = files.map((file) => ({
      file: typedFile(file),
      id: serial.current++,
    }));
    set((current) => [...current, ...entries]);
  }
  async function submit() {
    if ((!paused && phase !== "choose") || !count || controller.current) return;
    const active = new AbortController();
    controller.current = active;
    stage("adding");
    const out = queue.map((_, i) => results[i] || "");
    const claimed = new Set<string>();
    const connection = (
      navigator as Navigator & {
        connection?: { saveData?: boolean; effectiveType?: string };
      }
    ).connection;
    const concurrency =
      !cloud ||
      connection?.saveData ||
      /2g/.test(connection?.effectiveType || "")
        ? 1
        : Math.min(navigator.hardwareConcurrency >= 6 ? 3 : 2, count);
    const light: number[] = [],
      large: number[] = [];
    queue.forEach(({ file }, i) => {
      if (!out[i])
        (cloud &&
        (file.size > 32000000 || /video|raw|heic|heif/.test(file.type))
          ? large
          : light
        ).push(i);
    });
    let next = 0;
    // A single decoder lane for camera files and video leaves room for
    // ordinary images. Retry order and progress always refer to the input list.
    const task = async (camera = false) => {
      let n = 0;
      while (!active.signal.aborted) {
        const i = camera && n < large.length ? large[n++] : light[next++];
        if (i === undefined) return;
        const { file } = queue[i];
        let percent = 0,
          step = "Preparing";
        const emit = () => update((s) => ({ ...s, [i]: { percent, step } }));
        emit();
        try {
          const outcome = await addFile(
            file,
            album.id,
            by.trim() || (guest ? "Guest" : "Me"),
            undefined,
            guest,
            (v) => {
              percent = v;
              emit();
            },
            {
              signal: active.signal,
              claimed,
              status: (s) => {
                step = s;
                emit();
              },
            },
          );
          out[i] = outcome || "Added";
        } catch (e) {
          if (active.signal.aborted) return;
          out[i] =
            e instanceof DOMException
              ? cloud
                ? "Connection lost. Retry this file."
                : "Storage unavailable or full"
              : e instanceof Error
                ? e.message
                : "Could not save file";
        }
        mark([...out]);
      }
    };
    await Promise.all(
      Array.from({ length: concurrency }, (_, index) => task(index === 0)),
    );
    controller.current = null;
    stage(active.signal.aborted && out.some((s) => !s) ? "paused" : "done");
    await refresh(true);
  }
  const title = done
    ? "Added " + succeeded + " of " + count
    : "Add photos & videos";
  const canChoose = phase === "choose";
  const plan = useStore((s) => s.profile?.plan);
  const capacity =
    plan && (!plan.album || plan.album === album.id) && plan.until > Date.now()
      ? plan.book
      : limit;
  const remaining = Math.max(0, capacity - (album.reserved ?? used));
  return (
    <Dialog
      title={title}
      type={"importSheet " + phase + (count ? " queued" : "")}
      close={close}
      busy={busy}
      style={tint(album.cloth)}
      onFiles={canChoose ? append : undefined}
      artwork={
        <div className="albumStage" aria-hidden="true">
          <div className="importScene">
            <div className="loosePhoto firstPrint">
              <Snapshot
                key={queue[0]?.id ?? "a"}
                file={queue[0]?.file}
                m={prints[0]}
              />
            </div>
            <div className="loosePhoto nextPrint">
              <Snapshot
                key={queue[1]?.id ?? "b"}
                file={queue[1]?.file}
                m={prints[1]}
              />
            </div>
            <div className="importBook">
              <Book a={album} item={cover} />
            </div>
          </div>
          <div className="importTarget">
            <span>{album.name}</span>
            <small>
              {guest
                ? "Guest upload"
                : items.length + (items.length === 1 ? " file" : " files")}
            </small>
          </div>
          <div className="dropCurtain">
            <Upload />
            Drop to add
          </div>
        </div>
      }
    >
      <input
        hidden
        type="file"
        multiple
        accept={formats}
        ref={input}
        disabled={!canChoose}
        onChange={(e) => {
          append(Array.from(e.target.files || []));
          e.target.value = "";
        }}
      />
      {canChoose && (
        <label className="authorLine">
          <span className="inkAvatar" aria-hidden="true">
            {by.trim() ? Array.from(by.trim())[0].toUpperCase() : <UserRound />}
          </span>
          <span className="authorField">
            <span>
              Your name <small>Optional</small>
            </span>
            <input
              aria-label="Your name"
              maxLength={60}
              autoComplete="off"
              placeholder={guest ? "Guest" : "Me"}
              value={by}
              onChange={(e) => author(e.target.value)}
            />
          </span>
          <PenLine />
        </label>
      )}
      {!count ? (
        <div className="chooseSource">
          <button
            className="sheetAction"
            data-focus
            type="button"
            onClick={choose}
          >
            <ImagePlus />
            <Roll text="Choose files" />
            <ArrowUpRight />
          </button>
          <p>
            <span className="dropHint">Or drag files onto this window</span>
            <span className="touchHint">
              Pick photos and videos from your device
            </span>
          </p>
        </div>
      ) : (
        <>
          <div className="queueLabel">
            <span aria-live="polite">
              {busy
                ? "Adding " + finished + " of " + count
                : done
                  ? succeeded === count
                    ? "All files added"
                    : count - succeeded + " skipped"
                  : paused
                    ? "Paused · " + finished + " of " + count
                    : count + " selected"}{" "}
              <small>· {bytes(total)}</small>
            </span>
            {canChoose && (
              <button type="button" onClick={choose}>
                <Plus />
                Add more
              </button>
            )}
          </div>
          <div className="queueTray">
            {queue.slice(0, limitRows).map(({ id, file }, i) => {
              const result = results[i],
                failed = result && !saved(result);
              return (
                <div
                  key={id}
                  className={"queueRow" + (failed ? " skipped" : "")}
                >
                  <span className="queueThumb">
                    <Preview file={file} />
                  </span>
                  <span className="queueFile">
                    <b title={file.name}>{file.name}</b>
                    <small>
                      {result ||
                        (cloud && (busy || paused) && updates[i]
                          ? (paused ? "Paused" : updates[i].step) +
                            (updates[i].percent &&
                            !updates[i].step.includes("%")
                              ? " · " + updates[i].percent + "%"
                              : "")
                          : bytes(file.size))}
                    </small>
                  </span>
                  {canChoose ? (
                    <button
                      aria-label="Remove from queue"
                      title={"Remove " + file.name}
                      onClick={() =>
                        set(queue.filter((item) => item.id !== id))
                      }
                    >
                      <X />
                    </button>
                  ) : failed ? (
                    <CircleAlert />
                  ) : result ? (
                    <Check />
                  ) : (
                    <span className="queueWait" />
                  )}
                </div>
              );
            })}
            {limitRows < count && (
              <button
                className="underline"
                onClick={() => showRows((n) => n + 50)}
              >
                Show {Math.min(50, count - limitRows)} more
              </button>
            )}
          </div>
          {(busy || paused) && (
            <progress
              aria-label="Files processed"
              max={Math.max(total, 1)}
              value={Math.min(completed, Math.max(total, 1))}
            />
          )}
          {cloud && done && succeeded !== count && (
            <button
              className="underline"
              onClick={() => {
                set(queue.filter((_, i) => !saved(results[i])));
                update({});
                showRows(50);
                mark([]);
                stage("choose");
              }}
            >
              Retry skipped files
            </button>
          )}
          {canChoose && total > remaining && (
            <p className="capacityWarning" role="alert">
              This selection exceeds the space left. Files that don’t fit will
              be skipped.
            </p>
          )}
          {paused && (
            <p className="transferNote">
              You can close this window. Choose the same files here within 24
              hours to continue.
            </p>
          )}
          <button
            className="sheetAction"
            disabled={busy && !cloud}
            data-dismiss-sheet={done ? "" : undefined}
            onClick={
              done
                ? undefined
                : busy
                  ? () => controller.current?.abort()
                  : submit
            }
          >
            {paused ? (
              <>
                <Play />
                Resume upload
              </>
            ) : busy && cloud ? (
              <>
                <Pause />
                Pause upload
              </>
            ) : busy ? (
              "Adding files…"
            ) : done ? (
              <>
                <Roll text="Done" />
                <Check />
              </>
            ) : (
              <>
                <Roll text="Add to album" />
                <Upload />
              </>
            )}
          </button>
        </>
      )}
      {guest && cloud && done && succeeded === count && count > 0 && (
        <a
          className="row underline"
          href={base + "/guides/?via=guest"}
          rel="noreferrer"
          target="_blank"
        >
          Collect photos at your own event <ArrowUpRight />
        </a>
      )}
      <footer className="importInfo">
        {!count && (
          <small>
            {cloud
              ? "Photos, HEIC, RAW, MP4, MOV, WebM & MKV"
              : "JPG, PNG, WebP, AVIF, GIF, MP4, MOV, WebM"}
          </small>
        )}
        <span title="Files in Trash count toward the album limit">
          <Monitor />
          {cloud && guest ? (
            "Sends originals to the host"
          ) : (
            <>
              {cloud ? "Private storage" : "This browser only"} <i />{" "}
              {remaining === limit ? "1 GB" : bytes(remaining)} left in album
            </>
          )}
        </span>
      </footer>
    </Dialog>
  );
}
