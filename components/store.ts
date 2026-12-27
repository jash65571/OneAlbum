"use client";
import { originalName } from "./media-name";
import { cloud } from "./data";
import {
  api,
  ownerApi,
  guestPath,
  snapshot,
  upload,
  resetGuest,
  bindLibrary,
  CloudError,
  type Profile,
  type TransferControl,
  retry,
  hash,
  chunk,
} from "./cloud";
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
export const legacyDb = () =>
  openDB("onealbum-v1", 1, {
    upgrade(db) {
      for (const n of ["albums", "media", "files", "circles", "likes"])
        db.createObjectStore(n);
    },
  });
type State = {
  profile?: Profile;
  revision?: string;
  syncIssue?: string;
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
// Owner permissions are enforced again on every cloud request.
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
export function asBlob(value: Blob | StoredBytes) {
  return value instanceof Blob
    ? value
    : new Blob([value.bytes], { type: value.type });
}
async function asBytes(blob: Blob): Promise<StoredBytes> {
  return { bytes: await readBytes(blob), type: blob.type };
}
let requestId = 0,
  loading = false,
  retryOnConnect = false;
const cleared = {
  profile: undefined,
  revision: undefined,
  name: "",
  albums: [],
  removedAlbums: [],
  media: examples,
  trash: [],
  circles: [],
  undo: undefined,
  toast: "",
  syncIssue: "",
};
async function cloudRefresh(broadcast = false, passive = false): Promise<void> {
  if (passive && loading) return;
  const req = ++requestId,
    current = useStore.getState(),
    href = location.href;
  loading = true;
  try {
    if (onGuestPage() && !guestPath()) {
      change({ ...cleared, ready: true, error: "" });
      return;
    }
    const result = await snapshot(
      ((passive || (!onGuestPage() && current.profile)) && current.revision) ||
        "",
      current,
    );
    if (req !== requestId) return;
    if (href !== location.href && guestPath()) {
      resetGuest();
      return void cloudRefresh();
    }
    retryOnConnect = false;
    if (result) {
      const p = result.profile;
      bindLibrary(p?.id);
      if (p?.theme && p.theme !== current.profile?.theme) {
        document.documentElement.dataset.theme = p.theme;
        change({ dark: p.theme === "dark" });
        try {
          localStorage.setItem("oa-theme", p.theme);
        } catch {}
      }
      change({ ...result, ready: true, error: "", syncIssue: "" });
    } else if (current.syncIssue) change({ syncIssue: "" });
    if (broadcast) channel?.postMessage("reload");
  } catch (e) {
    if (req !== requestId) return;
    const denied = e instanceof CloudError && [401, 403].includes(e.status);
    if (denied && passive && guestPath() && current.revision) {
      resetGuest();
      return void cloudRefresh();
    }
    retryOnConnect = !(e instanceof CloudError) || e.status >= 500 || e.status === 408;
    if (denied) bindLibrary();
    const reason =
      e instanceof CloudError
        ? e.message
        : "Can’t connect to AlbumDays. Check your connection.";
    if (!denied && passive && current.ready && current.revision) {
      change({ syncIssue: reason });
      return;
    }
    change({
      ...cleared,
      ready: true,
      error: denied && !onGuestPage() ? "" : reason,
    });
  } finally {
    if (req === requestId) loading = false;
  }
}
export async function preference(
  patch: Partial<Pick<Profile, "name" | "theme" | "grid">>,
) {
  if(!cloud) return;
  if(!useStore.getState().profile) {
    // A theme change is explicit. Save it for signed-in readers without
    // fetching any albums. Signed-out readers keep their local preference.
    if(patch.theme && !onGuestPage() && !useStore.getState().ready) {
      try{await ownerApi("preferences",{theme:patch.theme})}
      catch(e){ if(!(e instanceof CloudError && e.status===401)) throw e; }
    }
    return;
  }
  await ownerApi("preferences", patch);
  await refresh(true);
}
export function leaveLibrary() {
  ++requestId;
  loading = retryOnConnect = false;
  bindLibrary();
  resetGuest();
  change({ ...cleared, modal: "", error: "" });
  channel?.postMessage("logout");
  location.replace("/OneAlbum/");
}
export async function signOut() {
  await api("auth/sign-out", {});
  leaveLibrary();
}
export async function refresh(broadcast = false) {
  if (cloud) return cloudRefresh(broadcast);
  try {
    const d = await legacyDb();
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
  if (cloud) {
    const reset = () => {
      retryOnConnect = false;
      bindLibrary();
      resetGuest();
      change({ ...cleared, ready: false, error: "" });
      void cloudRefresh();
    };
    try {
      if ("BroadcastChannel" in window) {
        channel = new BroadcastChannel("albumdays-cloud");
        channel.onmessage = (e) => {
          if (!onGuestPage()) {
            if (e.data === "logout") {
              modal();
              reset();
            }
            else void cloudRefresh(false, true);
          }
        };
      }
    } catch {}
    change({ dark: document.documentElement.dataset.theme === "dark" });
    reset();
    const poll = () => {
      if (
        !document.hidden &&
        (onGuestPage() || location.pathname.includes("/library/") || location.pathname.includes("/support/")) &&
        (useStore.getState().revision ||
          (!onGuestPage() && useStore.getState().error) ||
          retryOnConnect)
      )
        void cloudRefresh(false, true);
    };
    const timer = setInterval(poll, 12000);
    document.addEventListener("visibilitychange", poll);
    window.addEventListener("online", poll);
    window.addEventListener("pageshow", poll);
    const onHash = () => {
      if (onGuestPage()) reset();
    };
    window.addEventListener("hashchange", onHash);
    return () => {
      ++requestId;
      loading = retryOnConnect = false;
      bindLibrary();
      // Never keep guest media in memory on a public, inactive route.
      change({...cleared,ready:false,error:""});
      channel?.close();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", poll);
      window.removeEventListener("online", poll);
      window.removeEventListener("pageshow", poll);
      window.removeEventListener("hashchange", onHash);
    };
  }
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
  if (cloud)
    void preference({ theme: dark ? "dark" : "light" }).catch(() =>
      notify("Theme sync failed. Try again."),
    );
  try {
    localStorage.setItem("oa-theme", dark ? "dark" : "light");
  } catch {
    notify("Theme changed for this visit.");
  }
}
export async function save(kind: "albums" | "circles", item: Album | Circle) {
  requireLibrary();
  if (cloud) {
    if (kind === "circles")
      return saveCircle(item as Circle, new Set(), new Set());
    await ownerApi("album", item);
    return refresh(true);
  }
  const d = await legacyDb();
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
  if (cloud) {
    await ownerApi("guest-access", { id: album, enabled });
    return refresh(true);
  }
  const d = await legacyDb();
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
  if (cloud) {
    const ref = ({ id, trashedAt }: Album | Media) => ({ id, trashedAt });
    const { when } = await ownerApi<{ when: number }>("files", {
      action,
      files: files.map(ref),
      books: books.map(ref),
    });
    await refresh(true);
    if (action === "trash") {
      const mark = <T extends Media | Album>(m: T) => ({
        ...m,
        trashedAt: when,
      });
      notify(
        (books.length
          ? "Album"
          : files.length + (files.length === 1 ? " file" : " files")) +
          " moved to Trash",
        () => updateFiles("restore", files.map(mark), books.map(mark)),
      );
    } else
      notify(
        action === "restore"
          ? "Restored to your library"
          : "Removed from your library. Storage cleanup queued.",
      );
    return;
  }
  const d = await legacyDb();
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
  requireLibrary();
  if (cloud) {
    await ownerApi("remove-circle", { id });
    return refresh(true);
  }
  const d = await legacyDb();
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
  if (cloud) {
    if (!useStore.getState().profile) {
      modal("signin");
      return;
    }
    await ownerApi("favorites", {
      ids: items.filter((m) => !m.url).map((m) => m.id),
      samples: items.filter((m) => m.url).map((m) => m.id),
      value,
    });
    return refresh(true);
  }
  const d = await legacyDb();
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
  progress?: (percent: number) => void,
  ctrl?: TransferControl,
) {
  const params = new URLSearchParams(location.search);
  if (
    guest !== onGuestPage() ||
    (guest &&
      (draft || params.get("mode") === "view" || params.get("album") !== album))
  )
    throw Error("Uploads are unavailable here.");
  if (cloud) return upload(file, album, by, draft, guest, progress, ctrl);
  const task = async () => {
    const d = await legacyDb();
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
  requireLibrary();
  if (cloud) {
    await ownerApi("circle", {
      circle,
      previous: [...previous],
      chosen: [...chosen],
    });
    return refresh(true);
  }
  const d = await legacyDb();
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
// Resume only the bytes that haven't reached the sink. Check each 8 MiB
// boundary and the ordered digest before publishing the file or closing a ZIP.
export async function streamOriginal(
  m: Media,
  push: (data: Uint8Array<ArrayBuffer>) => Promise<void>,
) {
  if (!m.remote) {
    const blob = await original(m);
    for (let i = 0; i < blob.size; i += 1048576)
      await push(new Uint8Array(await readBytes(blob.slice(i, i + 1048576))));
    return;
  }
  let count = 0,
    used = 0;
  const parts: string[] = [],
    buffer = new Uint8Array(Math.min(m.size, chunk));
  let sinkError = false,
    expected = m.digest;
  await retry(async () => {
    if (count === m.size) return;
    if (sinkError) throw new CloudError("Could not write the download.", 400);
    const r = await fetch(m.remote + "/original", {
      cache: "no-store",
      redirect: "error",
      headers: count ? { Range: "bytes=" + count + "-" } : {},
      signal: AbortSignal.timeout(180000),
    });
    if (!r.ok || !r.body)
      throw new CloudError(
        "Original unavailable.",
        r.status,
        Number(r.headers.get("Retry-After")) || 0,
      );
    if (
      (count &&
        (r.status !== 206 ||
          r.headers.get("Content-Range") !==
            "bytes " + count + "-" + (m.size - 1) + "/" + m.size)) ||
      Number(r.headers.get("Content-Length")) !== m.size - count
    )
      throw new CloudError("Unexpected original size.", 400);
    const digest = r.headers.get("X-AlbumDays-Digest");
    if (digest && expected && expected !== digest)
      throw new CloudError("Original changed.", 409);
    expected ||= digest || undefined;
    const reader = r.body.getReader();
    try {
      while (count < m.size) {
        const { done, value } = await reader.read();
        if (done) throw Error("Incomplete original.");
        if (count + value.length > m.size)
          throw new CloudError("Unexpected original size.", 400);
        for (let i = 0; i < value.length;) {
          const n = Math.min(buffer.length - used, value.length - i);
          buffer.set(value.subarray(i, i + n), used);
          i += n;
          used += n;
          if (used === buffer.length || count + i === m.size) {
            parts.push(await hash(buffer.buffer.slice(0, used)));
            used = 0;
          }
        }
        try {
          await push(value as Uint8Array<ArrayBuffer>);
        } catch (e) {
          sinkError = true;
          throw e;
        }
        count += value.length;
      }
    } finally {
      await reader.cancel().catch(() => {});
    }
  });
  if (count !== m.size || !parts.length) throw Error("Incomplete original.");
  if (
    expected &&
    expected !== (await hash(new TextEncoder().encode(parts.join("")).buffer))
  )
    throw Error("Original verification failed.");
}
export async function original(m: Media): Promise<Blob> {
  if (m.remote) {
    const parts: Blob[] = [];
    await streamOriginal(m, async (b) => {
      parts.push(new Blob([b]));
    });
    return new Blob(parts, { type: m.type });
  }
  if (m.url) {
    const r = await fetch(m.url);
    if (!r.ok) throw Error("File unavailable");
    return r.blob();
  }
  const d = await legacyDb(),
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
  const target = await outputFile(
    safe(name) + ".zip",
    items.reduce((n, m) => n + m.size, 0),
    "application/zip",
  );
  try {
    const { Zip, ZipPassThrough } = await import("fflate");
    const zip = new Zip((err, data) => {
      if (err) throw err;
      target.add(data as Uint8Array<ArrayBuffer>);
    });
    for (const [i, m] of items.entries()) {
      const file = new ZipPassThrough(
        String(i + 1).padStart(3, "0") + "-" + originalName(m.name, m.type),
      );
      zip.add(file);
      await streamOriginal(m, async (data) => {
        file.push(data);
        await target.drain();
      });
      file.push(new Uint8Array(), true);
      progress(i + 1);
    }
    zip.end();
    await target.finish();
  } catch (error) {
    await target.abort();
    throw error;
  }
}
export async function outputFile(name: string, size: number, type: string) {
  type Picker = (opts: {
    suggestedName: string;
  }) => Promise<FileSystemFileHandle>;
  const picker = (window as Window & { showSaveFilePicker?: Picker })
    .showSaveFilePicker;
  // Stream directly to disk on large exports with a user-selected destination.
  const disk =
    picker && size > 128000000
      ? await (
          await picker.call(window, { suggestedName: name })
        ).createWritable()
      : undefined;
  const chunks: Blob[] = [],
    batch: BlobPart[] = [];
  let n = 0;
  const drain = async (force = false) => {
    if (!n || (!force && n < 4194304)) return;
    const slice = new Blob(batch);
    batch.length = 0;
    n = 0;
    if (disk) await disk.write(slice);
    else chunks.push(slice);
  };
  return {
    add(data: Uint8Array<ArrayBuffer>) {
      batch.push(data);
      n += data.byteLength;
    },
    drain,
    async finish() {
      await drain(true);
      if (disk) await disk.close();
      else download(new Blob(chunks, { type }), name);
      return !!disk;
    },
    async abort() {
      await disk?.abort().catch(() => {});
    },
  };
}
export async function saveOriginal(m: Media) {
  const target = await outputFile(originalName(m.name, m.type), m.size, m.type);
  try {
    await streamOriginal(m, async (data) => {
      target.add(data);
      await target.drain();
    });
    await target.finish();
  } catch (error) {
    await target.abort();
    throw error;
  }
}
