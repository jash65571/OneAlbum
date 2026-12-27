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
  readBytes,
  copyPhoto,
  same,
  safe,
} from "./model";
// Persisted database name. Renaming it would strand existing libraries.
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
  undo?: () => Promise<void>;
  trash: Media[];
  removedAlbums: Album[];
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
  trash: [],
  removedAlbums: [],
  modal: "",
  name: "",
  dark: false,
}));
export const change = useStore.setState;
// This is a UI boundary for a local library. Accounts and remote access
// require an authenticated backend. An upload name never grants privileges.
const onGuestPage = () => /\/guest(?:\/|$)/.test(location.pathname);
function requireLibrary() {
  if (onGuestPage()) throw Error("Open the owner library to manage uploads.");
}
export function modal(modal = "") {
  change({ modal });
}
let timer: ReturnType<typeof setTimeout>;
export function notify(toast: string, undo?: () => Promise<void>) {
  clearTimeout(timer);
  change({ toast, undo });
  timer = setTimeout(
    () => change({ toast: "", undo: undefined }),
    undo ? 9000 : 4200,
  );
}
let channel: BroadcastChannel | undefined;
// Some WebKit storage implementations accept ArrayBuffers but reject Blobs.
// Use the same object stores and keys, including for Trash and recovery.
type StoredBytes = { bytes: ArrayBuffer; type: string };
let useBuffers = false;
function asBlob(value: Blob | StoredBytes) {
  return value instanceof Blob
    ? value
    : new Blob([value.bytes], { type: value.type });
}
async function asBytes(blob: Blob): Promise<StoredBytes> {
  return { bytes: await readBytes(blob), type: blob.type };
}
export async function refresh(broadcast = false) {
  try {
    const d = await db();
    const [albums, media, circles, likes] = await Promise.all(
      ["albums", "media", "circles", "likes"].map((t) => d.getAll(t)),
    );
    const hidden = new Set(albums.filter((a) => a.trashedAt).map((a) => a.id));
    const stars = new Set(likes);
    // Original bytes and thumbnails are immutable for a given file ID.
    // Keep their object URLs alive across likes, restores and tab refreshes.
    const previous = useStore.getState();
    const cached = new Map(
      [...previous.media, ...previous.trash].map((m) => [m.id, m]),
    );
    const all: Media[] = [...media, ...examples]
      .map((m) => {
        const old = cached.get(m.id);
        const favorite = stars.has(m.id);
        if (old && old.trashedAt === m.trashedAt && old.favorite === favorite)
          return old;
        return {
          ...m,
          thumb: old?.thumb ?? (m.thumb && asBlob(m.thumb)),
          favorite,
        };
      })
      .sort((a, b) => b.date - a.date);
    change({
      removedAlbums: albums
        .filter((a) => a.trashedAt)
        .sort((a, b) => b.trashedAt - a.trashedAt),
      albums: albums
        .filter((a) => !a.trashedAt)
        .sort((a, b) => b.date.localeCompare(a.date)),
      media: all.filter((m) => !m.trashedAt && !hidden.has(m.album)),
      trash: all
        .filter((m) => m.trashedAt || hidden.has(m.album))
        .sort((a, b) => (b.trashedAt || 0) - (a.trashedAt || 0)),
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
  requireLibrary();
  const d = await db();
  try {
    const tx = d.transaction(kind, "readwrite");
    const stored = await tx.store.get(item.id);
    if (stored?.trashedAt) throw Error("Album is in Trash");
    await tx.store.put(
      kind === "albums"
        ? { ...item, uploadsPaused: stored?.uploadsPaused }
        : item,
      item.id,
    );
    await tx.done;
  } finally {
    d.close();
  }
  await refresh(true);
}
export async function setGuestUploads(album: string, enabled: boolean) {
  requireLibrary();
  const d = await db();
  try {
    const tx = d.transaction("albums", "readwrite");
    const current = await tx.store.get(album);
    if (!current || current.trashedAt) throw Error("Album unavailable");
    await tx.store.put({ ...current, uploadsPaused: !enabled }, album);
    await tx.done;
  } finally {
    d.close();
  }
  await refresh(true);
}
async function updateFiles(
  action: "trash" | "restore" | "purge",
  files: Media[],
  books: Album[],
) {
  requireLibrary();
  const d = await db();
  const when = Date.now();
  try {
    const tx = d.transaction(
      ["albums", "media", "likes", "files"],
      "readwrite",
    );
    const albums = tx.objectStore("albums"),
      media = tx.objectStore("media");
    // Validate the exact version that was reviewed, including across tabs.
    const [storedBooks, storedFiles] = await Promise.all([
      albums.getAll() as Promise<Album[]>,
      media.getAll() as Promise<Media[]>,
    ]);
    const bookMap = new Map(storedBooks.map((a) => [a.id, a]));
    const fileMap = new Map(storedFiles.map((m) => [m.id, m]));
    const group = new Set(books.map((a) => a.id));
    const targets = new Set(files.map((m) => m.id));
    const changed = (a: Media | Album, b?: Media | Album) =>
      !b ||
      a.trashedAt !== b.trashedAt ||
      (action === "trash" ? !!b.trashedAt : !b.trashedAt);
    if (
      books.some((a) => a.sample || changed(a, bookMap.get(a.id))) ||
      files.some(
        (m) =>
          m.url ||
          fileMap.get(m.id)?.album !== m.album ||
          changed(m, fileMap.get(m.id)) ||
          bookMap.get(m.album)?.trashedAt,
      )
    ) {
      await tx.done;
      throw Error("This selection changed. Please try again.");
    }
    for (const a of storedBooks) {
      if (group.has(a.id)) {
        if (action === "purge") await albums.delete(a.id);
        else
          await albums.put(
            { ...a, trashedAt: action === "trash" ? when : undefined },
            a.id,
          );
      } else if (action === "purge" && a.cover && targets.has(a.cover)) {
        await albums.put({ ...a, cover: undefined }, a.id);
      }
    }
    for (const m of storedFiles) {
      if (action === "purge" && (targets.has(m.id) || group.has(m.album))) {
        await Promise.all(
          ["media", "files", "likes"].map((t) =>
            tx.objectStore(t).delete(m.id),
          ),
        );
      } else if (targets.has(m.id)) {
        await media.put(
          { ...m, trashedAt: action === "trash" ? when : undefined },
          m.id,
        );
      }
    }
    await tx.done;
  } finally {
    d.close();
  }
  await refresh(true);
  if (action === "trash") {
    const label = books.length
      ? "Album"
      : files.length + (files.length === 1 ? " file" : " files");
    const mark = <T extends Media | Album>(m: T) => ({ ...m, trashedAt: when });
    notify(label + " moved to Trash", () =>
      updateFiles("restore", files.map(mark), books.map(mark)),
    );
  } else
    notify(
      action === "restore" ? "Restored to your library" : "Permanently deleted",
    );
}
export const deleteFiles = (items: Media[]) => updateFiles("trash", items, []);
export const restore = (items: Media[], books: Album[] = []) =>
  updateFiles("restore", items, books);
export const purge = (items: Media[], books: Album[] = []) =>
  updateFiles("purge", items, books);
export const trashAlbum = (a: Album) => updateFiles("trash", [], [a]);
export async function removeCircle(id: string) {
  const d = await db();
  try {
    const tx = d.transaction(["albums", "circles"], "readwrite");
    for (const a of await tx.objectStore("albums").getAll())
      if (a.circle === id)
        await tx.objectStore("albums").put({ ...a, circle: "" }, a.id);
    await tx.objectStore("circles").delete(id);
    await tx.done;
  } finally {
    d.close();
  }
  await refresh(true);
}
export async function favorites(items: Media[], value: boolean) {
  requireLibrary();
  const d = await db();
  try {
    const tx = d.transaction(["likes", "media"], "readwrite");
    const likes = tx.objectStore("likes");
    for (const m of items) {
      if (!m.url) {
        const persisted = await tx.objectStore("media").get(m.id);
        if (!persisted || persisted.trashedAt) continue;
      }
      if (value) await likes.put(m.id, m.id);
      else await likes.delete(m.id);
    }
    await tx.done;
  } finally {
    d.close();
  }
  await refresh(true);
}
export async function like(m: Media) {
  try {
    await favorites([m], !m.favorite);
  } catch {
    notify("Could not update favorites.");
  }
}
async function preview(file: Blob): Promise<Blob> {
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
  guest = false,
) {
  const params = new URLSearchParams(location.search);
  if (
    guest !== onGuestPage() ||
    (guest &&
      (draft || params.get("mode") === "view" || params.get("album") !== album))
  )
    throw Error("Uploads are unavailable here.");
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
          (await same(file, asBlob(await d.get("files", m.id))))
        ) {
          if (m.trashedAt) throw Error("Already in Trash. Restore it there.");
          if (draft) {
            await save("albums", { ...draft, cover: m.id });
            return;
          }
          throw Error("Duplicate skipped");
        }
      validate(
        file,
        items.reduce((n, m) => n + m.size, 0),
      );
      // A failed file-backed URL can still decode from memory. Save the
      // exact bytes that passed decoding, including on storage fallback.
      let thumb: Blob;
      try {
        thumb = await preview(file);
      } catch (error) {
        if (!file.type.startsWith("image/")) throw error;
        file = await copyPhoto(file);
        thumb = await preview(file);
      }
      const id = crypto.randomUUID();
      const m: Media = {
        id,
        name: file.name,
        type: file.type,
        by: by.trim() || "Guest",
        source: guest ? "guest" : "library",
        size: file.size,
        album,
        date: Date.now(),
        thumb,
      };
      async function persist(buffers: boolean) {
        // Finish asynchronous reads before the write transaction opens.
        const original = buffers ? await asBytes(file) : file;
        const record = buffers ? { ...m, thumb: await asBytes(thumb) } : m;
        const tx = d.transaction(["albums", "files", "media"], "readwrite");
        try {
          const parent = await tx.objectStore("albums").get(album);
          if (parent?.trashedAt) throw Error("Album is in Trash");
          if (guest && parent?.uploadsPaused)
            throw Error("Guest uploads are paused.");
          if (!draft && !demos.some((a) => a.id === album) && !parent)
            throw Error("Album unavailable");
          await tx.objectStore("files").put(original, id);
          await tx.objectStore("media").put(record, id);
          if (draft)
            await tx
              .objectStore("albums")
              .put(
                { ...draft, cover: id, uploadsPaused: parent?.uploadsPaused },
                album,
              );
          await tx.done;
        } catch (error) {
          try {
            tx.abort();
          } catch {
            /* already closed */
          }
          await tx.done.catch(() => {});
          throw error;
        }
      }
      const buffers = useBuffers;
      try {
        await persist(buffers);
      } catch (error) {
        if (
          buffers ||
          !(error instanceof DOMException) ||
          !(
            error.name === "DataCloneError" ||
            (error.name === "UnknownError" &&
              /blob|file data/i.test(error.message))
          )
        )
          throw error;
        await persist(true);
        useBuffers = true;
      }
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
      if (!a.trashedAt && chosen.has(a.id) !== previous.has(a.id)) {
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
  return asBlob(file);
}
export function download(blob: Blob, name: string) {
  const el = document.createElement("a");
  el.href = URL.createObjectURL(blob);
  el.download = safe(name);
  el.hidden = true;
  (document.querySelector("dialog[open]") ?? document.body).append(el);
  try {
    el.click();
  } finally {
    el.remove();
    setTimeout(() => URL.revokeObjectURL(el.href), 60000);
  }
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
      file.push(new Uint8Array(await readBytes(blob.slice(j, j + 1048576))));
    file.push(new Uint8Array(), true);
    progress(i + 1);
  }
  zip.end();
  download(new Blob(chunks, { type: "application/zip" }), safe(name) + ".zip");
}
