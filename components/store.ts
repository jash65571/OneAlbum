"use client";
import { create } from "zustand";
import { openDB } from "idb";
import {
  Album,
  Media,
  Circle,
  examples,
  demos,
  validate,
  same,
  safe,
} from "./model";
const db = () =>
  openDB("onealbum-v1", 1, {
    upgrade(db) {
      for (const n of ["albums", "media", "files", "circles", "likes"])
        db.createObjectStore(n);
    },
  });
type State = {
  albums: Album[];
  media: Media[];
  circles: Circle[];
  ready: boolean;
  error: string;
  toast: string;
  modal: string;
  name: string;
  dark: boolean;
};
export const useStore = create<State>(() => ({
  albums: [],
  media: examples,
  circles: [],
  ready: false,
  error: "",
  toast: "",
  modal: "",
  name: "",
  dark: false,
}));
export const change = useStore.setState;
export function modal(modal = "") {
  change({ modal });
}
let timer: ReturnType<typeof setTimeout>;
export function notify(toast: string) {
  clearTimeout(timer);
  change({ toast });
  timer = setTimeout(() => change({ toast: "" }), 4200);
}
let channel: BroadcastChannel | undefined;
export async function refresh(broadcast = false) {
  try {
    const d = await db();
    const [albums, media, circles, likes] = await Promise.all(
      ["albums", "media", "circles", "likes"].map((t) => d.getAll(t)),
    );
    const all: Media[] = [...media, ...examples]
      .map((m) => ({ ...m, favorite: likes.includes(m.id) }))
      .sort((a, b) => b.date - a.date);
    change({
      albums: albums.sort((a, b) => b.date.localeCompare(a.date)),
      media: all,
      circles,
      ready: true,
      error: "",
    });
    d.close();
    if (broadcast) channel?.postMessage("reload");
  } catch {
    change({
      ready: true,
      error: "Storage unavailable. Enable site storage or try another browser.",
    });
  }
}
export function start() {
  try {
    change({
      dark: document.documentElement.dataset.theme === "dark",
      name: localStorage.getItem("oa-name") || "",
    });
    if ("BroadcastChannel" in window) {
      channel = new BroadcastChannel("oa-data");
      channel.onmessage = () => refresh();
    }
  } catch {}
  refresh();
  return () => channel?.close();
}
let transition: ViewTransition | undefined;
export function theme(origin?: HTMLElement) {
  const root = document.documentElement;
  if (
    !origin ||
    !document.startViewTransition ||
    matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    applyTheme();
    return;
  }
  const rect = origin.getBoundingClientRect();
  root.style.setProperty("--iris-x", rect.left + rect.width / 2 + "px");
  root.style.setProperty("--iris-y", rect.top + rect.height / 2 + "px");
  root.classList.add("switching");
  transition?.skipTransition();
  const next = document.startViewTransition(applyTheme);
  transition = next;
  next.finished.finally(() => {
    if (transition !== next) return;
    transition = undefined;
    root.classList.remove("switching");
    root.style.removeProperty("--iris-x");
    root.style.removeProperty("--iris-y");
  });
}
function applyTheme() {
  const dark = !useStore.getState().dark;
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  change({ dark });
  try {
    localStorage.setItem("oa-theme", dark ? "dark" : "light");
  } catch {
    notify("Theme changed for this visit.");
  }
}
export async function save(kind: "albums" | "circles", item: Album | Circle) {
  const d = await db();
  await d.put(kind, item, item.id);
  d.close();
  await refresh(true);
}
export async function remove(kind: "albums" | "media" | "circles", id: string) {
  const d = await db();
  const tx = d.transaction(
    ["albums", "media", "files", "circles", "likes"],
    "readwrite",
  );
  if (kind === "circles") {
    for (const a of await tx.objectStore("albums").getAll())
      if (a.circle === id)
        await tx.objectStore("albums").put({ ...a, circle: "" }, a.id);
  } else {
    for (const m of await tx.objectStore("media").getAll())
      if (kind === "albums" ? m.album === id : m.id === id) {
        await Promise.all(
          ["media", "files", "likes"].map((t) =>
            tx.objectStore(t).delete(m.id),
          ),
        );
      }
  }
  await tx.objectStore(kind).delete(id);
  await tx.done;
  d.close();
  await refresh(true);
}
export async function like(m: Media) {
  try {
    const d = await db();
    if (m.favorite) await d.delete("likes", m.id);
    else await d.put("likes", m.id, m.id);
    d.close();
    await refresh(true);
  } catch {
    notify("Could not update favorites.");
  }
}
async function preview(file: File) {
  const video = file.type.startsWith("video");
  const el = video ? document.createElement("video") : new Image();
  const url = URL.createObjectURL(file);
  try {
    await new Promise<void>((ok, no) => {
      const timeout = setTimeout(() => no(Error("Preview timed out")), 18000);
      const success = () => {
        clearTimeout(timeout);
        ok();
      };
      el.onerror = () => {
        clearTimeout(timeout);
        no(Error("Cannot open file in this browser"));
      };
      if (el instanceof HTMLVideoElement) {
        el.muted = true;
        el.playsInline = true;
        el.preload = "auto";
        el.onloadeddata = success;
      } else el.onload = success;
      el.src = url;
    });
    const [w, h] =
      el instanceof HTMLVideoElement
        ? [el.videoWidth, el.videoHeight]
        : [el.naturalWidth, el.naturalHeight];
    if (!w || !h) throw Error("Cannot read dimensions");
    const canvas = document.createElement("canvas"),
      ratio = Math.min(850 / Math.max(w, h), 1);
    canvas.width = Math.max(1, Math.round(w * ratio));
    canvas.height = Math.max(1, Math.round(h * ratio));
    canvas.getContext("2d")!.drawImage(el, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((res, rej) =>
      canvas.toBlob(
        (b) => (b ? res(b) : rej(Error("Preview failed"))),
        "image/webp",
        0.85,
      ),
    );
  } finally {
    URL.revokeObjectURL(url);
    if (el instanceof HTMLVideoElement) {
      el.removeAttribute("src");
      el.load();
    }
  }
}
export async function addFile(
  file: File,
  album: string,
  by: string,
  draft?: Album,
) {
  const task = async () => {
    const d = await db();
    try {
      const items: Media[] = (await d.getAll("media")).filter(
        (m) => m.album === album,
      );
      validate(file, 0);
      for (const m of items)
        if (
          m.size === file.size &&
          (await same(file, await d.get("files", m.id)))
        ) {
          if (draft) {
            await d.put("albums", { ...draft, cover: m.id }, album);
            return;
          }
          throw Error("Duplicate skipped");
        }
      validate(
        file,
        items.reduce((n, m) => n + m.size, 0),
      );
      const thumb = await preview(file),
        id = crypto.randomUUID();
      const m: Media = {
        id,
        name: file.name,
        type: file.type,
        by: by.trim() || "Guest",
        size: file.size,
        album,
        date: Date.now(),
        thumb,
      };
      const tx = d.transaction(["albums", "files", "media"], "readwrite");
      if (
        !draft &&
        !demos.some((a) => a.id === album) &&
        !(await tx.objectStore("albums").get(album))
      )
        throw Error("Album unavailable");
      if (draft)
        await tx.objectStore("albums").put({ ...draft, cover: id }, album);
      await tx.objectStore("files").put(file, id);
      await tx.objectStore("media").put(m, id);
      await tx.done;
    } finally {
      d.close();
    }
  };
  if (navigator.locks) await navigator.locks.request("oa-" + album, task);
  else await task();
}
export async function saveCircle(
  circle: Circle,
  previous: Set<string>,
  chosen: Set<string>,
) {
  const d = await db();
  try {
    const tx = d.transaction(["circles", "albums"], "readwrite");
    const albums = tx.objectStore("albums");
    await tx.objectStore("circles").put(circle, circle.id);
    for (const a of await albums.getAll()) {
      if (chosen.has(a.id) !== previous.has(a.id)) {
        await albums.put(
          { ...a, circle: chosen.has(a.id) ? circle.id : "" },
          a.id,
        );
      }
    }
    await tx.done;
  } finally {
    d.close();
  }
  await refresh(true);
}
export async function original(m: Media): Promise<Blob> {
  if (m.url) {
    const r = await fetch(m.url);
    if (!r.ok) throw Error("File unavailable");
    return r.blob();
  }
  const d = await db(),
    file = await d.get("files", m.id);
  d.close();
  if (!file) throw Error("File unavailable");
  return file;
}
export function download(blob: Blob, name: string) {
  const el = document.createElement("a");
  el.href = URL.createObjectURL(blob);
  el.download = safe(name);
  el.click();
  setTimeout(() => URL.revokeObjectURL(el.href), 60000);
}
export async function archive(
  items: Media[],
  name: string,
  progress: (n: number) => void,
) {
  const { Zip, ZipPassThrough } = await import("fflate");
  const chunks: BlobPart[] = [];
  const zip = new Zip((err, chunk) => {
    if (err) throw err;
    chunks.push(chunk as Uint8Array<ArrayBuffer>);
  });
  for (const [i, m] of items.entries()) {
    const file = new ZipPassThrough(
      String(i + 1).padStart(3, "0") + "-" + safe(m.name),
    );
    zip.add(file);
    const blob = await original(m);
    for (let j = 0; j < blob.size; j += 1048576)
      file.push(new Uint8Array(await blob.slice(j, j + 1048576).arrayBuffer()));
    file.push(new Uint8Array(), true);
    progress(i + 1);
  }
  zip.end();
  download(new Blob(chunks, { type: "application/zip" }), safe(name) + ".zip");
}
