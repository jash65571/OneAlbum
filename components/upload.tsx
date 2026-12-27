"use client";
import { cloud } from "./data";
import { useMemo, useRef, useState } from "react";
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
  "image/jpeg,image/png,image/webp,image/avif,image/gif,video/mp4,video/webm,video/quicktime";

function Preview({ file }: { file: File }) {
  const image =
    file.type.startsWith("image/") && formats.split(",").includes(file.type);
  const [retry, setRetry] = useState<File>();
  const src = useSource(image ? (retry ?? file) : undefined);
  const [bad, fail] = useState(false);
  if (!image || bad)
    return file.type.startsWith("video/") ? <FileVideo /> : <CircleAlert />;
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
  const [percent, progress] = useState(0);
  const [results, mark] = useState<string[]>([]);
  const [phase, stage] = useState<"choose" | "adding" | "done">("choose");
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
  const succeeded = results.filter((r) => r === "Added").length;
  const choose = () => input.current?.click();
  function append(files: File[]) {
    const entries = files.map((file) => ({
      file: typedFile(file),
      id: serial.current++,
    }));
    set((current) => [...current, ...entries]);
  }
  async function submit() {
    if (phase !== "choose" || !count) return;
    stage("adding");
    const out: string[] = [];
    for (const { file } of queue) {
      try {
        progress(0);
        await addFile(
          file,
          album.id,
          by.trim() || (guest ? "Guest" : "Me"),
          undefined,
          guest,
          progress,
        );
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
      progress(0);
    }
    await refresh(true);
    stage("done");
  }
  const title = done
    ? "Added " + succeeded + " of " + count
    : "Add photos & videos";
  const canChoose = !busy && !done;
  const remaining = Math.max(0, limit - (album.reserved ?? used));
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
                ? "Adding " + results.length + " of " + count
                : done
                  ? succeeded === count
                    ? "All files added"
                    : count - succeeded + " skipped"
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
            {queue.map(({ id, file }, i) => {
              const result = results[i],
                failed = result && result !== "Added";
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
                        (cloud && busy && i === results.length
                          ? percent
                            ? percent + "%"
                            : "Preparing…"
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
          </div>
          {busy && (
            <progress
              aria-label="Files processed"
              max={count}
              value={results.length + percent / 100}
            />
          )}
          {cloud && done && succeeded !== count && (
            <button
              className="underline"
              onClick={() => {
                set(queue.filter((_, i) => results[i] !== "Added"));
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
          <button
            className="sheetAction"
            disabled={busy}
            data-dismiss-sheet={done ? "" : undefined}
            onClick={done ? undefined : submit}
          >
            {busy ? (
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
      <footer className="importInfo">
        {!count && <small>JPG, PNG, WebP, AVIF, GIF, MP4, MOV, WebM</small>}
        <span title="Files in Trash count toward the 1 GB album limit">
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
