"use client";
import { cloud } from "./data";
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
  type PointerEvent,
} from "react";
import { Panel } from "./panel";
import { Swatches } from "./swatches";
import { cloths, stops, nextColor, type Finish, partner, rgb } from "./colors";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { signal } from "./signal";
import {
  ArrowLeft,
  ArrowRight,
  ImagePlus,
  SlidersHorizontal,
  Plus,
  CalendarDays,
  MapPin,
  Users,
  Bookmark,
} from "lucide-react";
import { Book, tint, prints, coverItem, useSource, font, Roll } from "./print";
import { Album, Media, types, typedFile, copyPhoto, validate } from "./model";
import { useStore, modal, save, addFile, notify, refresh } from "./store";
import { today, detail, base } from "./data";
const Light = dynamic(() => import("./light"), { ssr: false });
type FrameProps = {
  title: string;
  action: string;
  close: () => void;
  busy: boolean;
  error: string;
  submit: () => Promise<void>;
  color: Finish;
  children: ReactNode;
  panel?: boolean;
  dismiss?: () => void;
};
export function Editor({
  title,
  action,
  close,
  busy,
  error,
  submit,
  color,
  children,
  panel,
  dismiss,
}: FrameProps) {
  const [start, end] = stops(color);
  const el = useRef<HTMLDialogElement>(null),
    [exit, leave] = useState("");
  useEffect(() => {
    const d = el.current!;
    d.showModal();
    if (matchMedia("(pointer:fine)").matches)
      (d.querySelector("[name=name]") as HTMLElement)?.focus({
        preventScroll: true,
      });
    return () => d.close();
  }, []);
  function cancel() {
    if (!busy && !exit) {
      leave("cancelling");
      setTimeout(
        close,
        matchMedia("(prefers-reduced-motion:reduce)").matches ? 0 : 320,
      );
    }
  }
  function send(e: FormEvent) {
    e.preventDefault();
    if (!busy && !exit) submit();
  }
  return (
    <dialog
      ref={el}
      className={
        "editor " + exit + (busy ? " saving" : "") + (panel ? " choosing" : "")
      }
      style={tint(color)}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        if (panel) dismiss?.();
        else cancel();
      }}
    >
      <div className="ambience">
        <Light
          index={typeof color === "number" ? (cloths[color]?.[3] ?? 0) : 0}
          custom={
            typeof color === "number"
              ? undefined
              : [...rgb(start), ...rgb(end || partner(start))]
          }
        />
      </div>
      <form onSubmit={send} noValidate>
        <header className="editorHead">
          <button
            type="button"
            className="backward"
            disabled={busy}
            onClick={cancel}
          >
            <ArrowLeft />
            <Roll text="Cancel" />
          </button>
          <h2>{title}</h2>
          <button type="submit" disabled={busy} className="pill solid">
            <Roll text={busy ? "Saving…" : action} />
            <ArrowRight />
          </button>
        </header>
        <div className="worktop">{children}</div>
        <footer className="editorFoot">
          {error ? (
            <span role="alert">{error}</span>
          ) : (
            <span>
              {cloud ? "Saved to your account" : "Saved in this browser only"}
            </span>
          )}
        </footer>
      </form>
    </dialog>
  );
}
function Choice({ item }: { item: Media }) {
  const src = useSource(item.thumb);
  return src ? <img alt="" src={src} /> : null;
}
export function AlbumForm({
  album,
  circle,
  close = () => modal(),
}: {
  album?: Album;
  circle?: string;
  close?: () => void;
}) {
  const { albums, circles, media, ready, error, name } = useStore(),
    router = useRouter();
  const [a, set] = useState<Album>(
    () =>
      album || {
        id: crypto.randomUUID(),
        name: "",
        date: today(),
        type: "Everyday",
        circle,
        cloth: ready ? nextColor(albums.map((a) => a.cloth)) : undefined,
      },
  );
  useEffect(() => {
    if (!album && ready)
      set((current) =>
        current.cloth === undefined
          ? { ...current, cloth: nextColor(albums.map((a) => a.cloth)) }
          : current,
      );
  }, [ready, albums, album]);
  const [busy, run] = useState(false),
    [err, fail] = useState(""),
    [panel, open] = useState(""),
    [file, choose] = useState<File>(),
    [proof, setProof] = useState<Blob>(),
    [decoding, decode] = useState(false),
    [over, drag] = useState(false);
  const input = useRef<HTMLInputElement>(null),
    title = useRef<HTMLTextAreaElement>(null),
    object = useRef<HTMLDivElement>(null);
  const src = useSource(file ? proof || file : undefined);
  const items = media.filter((m) => m.album === a.id);
  const selected = coverItem(a, items);
  const update = (patch: Partial<Album>) => {
    set((old) => ({ ...old, ...patch }));
    fail("");
  };
  const tiltFrame = useRef(0);
  useEffect(() => () => cancelAnimationFrame(tiltFrame.current), []);
  function tilt(e: PointerEvent<HTMLDivElement>) {
    if (
      e.pointerType !== "mouse" ||
      matchMedia("(prefers-reduced-motion:reduce)").matches
    )
      return;
    const { currentTarget, clientX, clientY } = e;
    cancelAnimationFrame(tiltFrame.current);
    tiltFrame.current = requestAnimationFrame(() => {
      if (!object.current) return;
      const r = currentTarget.getBoundingClientRect();
      const x = (clientX - r.left) / r.width - 0.5,
        y = (clientY - r.top) / r.height - 0.5;
      object.current.style.setProperty("--tx", -y * 8 + "deg");
      object.current.style.setProperty("--ty", x * 11 + "deg");
      object.current.style.setProperty("--beam", 50 + x * 85 + "%");
    });
  }
  function reset() {
    cancelAnimationFrame(tiltFrame.current);
    object.current?.removeAttribute("style");
  }
  async function pick(f?: File) {
    if (!f || decoding) return;
    f = typedFile(f);
    decode(true);
    open("");
    fail("");
    try {
      if (!f.type.startsWith("image/"))
        throw Error("Choose a JPEG, PNG, WebP, AVIF or GIF photo.");
      validate(f, 0);
      const decodeCover = async (photo: File) => {
        const url = URL.createObjectURL(photo);
        try {
          const img = new Image();
          img.src = url;
          await img.decode();
        } finally {
          URL.revokeObjectURL(url);
        }
      };
      try {
        await decodeCover(f);
        setProof(undefined);
      } catch {
        if (
          cloud &&
          ["image/x-raw", "image/heic", "image/heif"].includes(f.type)
        ) {
          const p = await (await import("./previews")).previews(f);
          if (p.failed) throw Error("Cannot preview cover.");
          setProof(p.bytes.slice(p.length, undefined, "image/jpeg"));
        } else {
          f = await copyPhoto(f);
          await decodeCover(f);
          setProof(undefined);
        }
      }
      choose(f);
      update({ cover: undefined, print: undefined });
    } catch {
      fail("Choose a readable JPEG, PNG, WebP, AVIF or GIF photo.");
    } finally {
      decode(false);
    }
  }
  async function submit() {
    if (decoding) return;
    if (!a.name.trim()) {
      fail("Give your album a name.");
      title.current?.focus();
      return;
    }
    if (!ready || error) {
      fail(error || "Library is opening. Try again in a moment.");
      return;
    }
    if (!a.date || a.date.length !== 10) {
      fail("Choose a valid date in Details.");
      open("details");
      return;
    }
    const clean = { ...a, name: a.name.trim(), place: a.place?.trim() };
    run(true);
    const wait = new Promise((r) =>
      setTimeout(
        r,
        matchMedia("(prefers-reduced-motion:reduce)").matches ? 0 : 450,
      ),
    );
    try {
      if (file) {
        // The cloud needs an album before reserving space for its cover.
        // Keep its version in this editor so retrying never creates a second book.
        if (cloud && !clean.version) {
          const { ownerApi } = await import("./cloud");
          const saved = await ownerApi<{ version: number }>("album", clean);
          clean.version = saved.version;
          update({ version: saved.version });
          await refresh(true);
        }
        await addFile(file, a.id, name || "Me", clean);
        await refresh(true);
      } else await save("albums", clean);
      await wait;
      close();
      if (!album) {
        signal("created");
        router.push(detail(a.id));
      }
      notify(album ? "Changes saved" : "Album created");
    } catch (e) {
      run(false);
      fail(
        e instanceof Error && (cloud || e.message.includes("limit"))
          ? e.message
          : "Could not save. Check your browser storage and try again.",
      );
    }
  }
  const dismiss = () => open("");
  return (
    <Editor
      title={album ? "Edit album" : "New album"}
      close={close}
      action={
        decoding ? "Loading photo…" : album ? "Save changes" : "Create album"
      }
      submit={submit}
      busy={busy}
      error={err || error}
      color={a.cloth ?? 0}
      panel={!!panel}
      dismiss={dismiss}
    >
      <div className="binder">
        <div
          className={"turntable" + (over ? " dropping" : "")}
          onPointerMove={tilt}
          onPointerLeave={reset}
          onDragOver={(e) => {
            e.preventDefault();
            drag(true);
          }}
          onDragLeave={() => drag(false)}
          onDrop={(e) => {
            e.preventDefault();
            drag(false);
            pick(e.dataTransfer.files[0]);
          }}
        >
          <div ref={object} className="tilt">
            <Book
              a={a}
              item={selected}
              source={src}
              pick={() => !decoding && open("photo")}
              date={() => open("details")}
            >
              <textarea
                name="name"
                aria-label="Album name"
                aria-invalid={!!err && !a.name.trim()}
                ref={title}
                rows={1}
                placeholder="Name your album"
                maxLength={80}
                value={a.name}
                style={{
                  fontSize: font(a.name),
                  ...(!a.name
                    ? {}
                    : { "--lines": a.name.length > 20 ? "3.5em" : "2.4em" }),
                }}
                onChange={(e) =>
                  update({ name: e.target.value.replace(/[\r\n]/g, " ") })
                }
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    if (!busy) submit();
                  }
                }}
              />
            </Book>
          </div>
        </div>
        <div className="bookTools">
          <Swatches
            value={a.cloth ?? 0}
            used={albums.map((x) => x.cloth)}
            update={(cloth) => update({ cloth })}
          />
          <div className="toolRow">
            <button
              type="button"
              disabled={decoding}
              onClick={() => open("photo")}
            >
              <ImagePlus />
              <Roll text="Cover photo" />
            </button>
            <button type="button" onClick={() => open("details")}>
              <SlidersHorizontal />
              <Roll text="Details" />
            </button>
          </div>
        </div>
      </div>
      {panel === "photo" && (
        <Panel title="Cover photo" close={dismiss}>
          <input
            ref={input}
            type="file"
            hidden
            accept={
              "image/jpeg,image/png,image/webp,image/avif,image/gif" +
              (cloud
                ? ",image/bmp,.heic,.heif,.hif,.dng,.arw,.cr2,.cr3,.nef,.nrw,.orf,.rw2,.raf,.pef,.srw"
                : "")
            }
            onChange={(e) => pick(e.target.files?.[0])}
          />
          <button
            type="button"
            className="newPhoto"
            onClick={() => input.current?.click()}
          >
            <Plus />
            Choose from device
          </button>
          <p className="sheetInfo">
            Your photo will also be added to the album.
          </p>
          <div className="printGrid">
            {prints.map((p, i) => (
              <button
                key={p}
                type="button"
                aria-label={p}
                aria-pressed={!file && !selected && i === (a.print ?? 0)}
                onClick={() => {
                  choose(undefined);
                  update({ print: i, cover: undefined });
                  dismiss();
                }}
              >
                <img src={base + "/prints/" + i + ".webp"} alt="" />
              </button>
            ))}
          </div>
          {items.length > 0 && (
            <>
              <p className="sheetInfo">From this album</p>
              <div className="printGrid">
                {items.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    aria-label={m.name}
                    aria-pressed={!file && m.id === selected?.id}
                    onClick={() => {
                      choose(undefined);
                      update({ print: undefined, cover: m.id });
                      dismiss();
                    }}
                  >
                    <Choice item={m} />
                  </button>
                ))}
              </div>
            </>
          )}
        </Panel>
      )}
      {panel === "details" && (
        <Panel title="Album details" close={dismiss}>
          <div className="detailsList">
            <label>
              <CalendarDays /> Date
              <input
                type="date"
                name="date"
                value={a.date}
                min="0001-01-01"
                max="9999-12-31"
                onChange={(e) => update({ date: e.target.value })}
                onBlur={() => {
                  if (!a.date) update({ date: today() });
                }}
              />
            </label>
            <label>
              <Bookmark />
              Occasion
              <select
                name="type"
                value={a.type}
                onChange={(e) => update({ type: e.target.value })}
              >
                {types.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            <label>
              <MapPin />
              Location
              <input
                name="place"
                maxLength={80}
                placeholder="Add a place"
                value={a.place || ""}
                onChange={(e) => update({ place: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    dismiss();
                  }
                }}
              />
            </label>
            {circles.length > 0 && (
              <label>
                <Users />
                Circle
                <select
                  name="circle"
                  value={a.circle || ""}
                  onChange={(e) => update({ circle: e.target.value })}
                >
                  <option value="">No circle</option>
                  {circles.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        </Panel>
      )}
    </Editor>
  );
}
