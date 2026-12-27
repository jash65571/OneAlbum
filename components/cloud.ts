"use client";
import {
  type Album,
  type Circle,
  type Media,
  demos,
  examples,
  readBytes,
  validate,
} from "./model";
import { cloud } from "./data";
export type Profile = {
  id: string;
  name: string;
  theme?: string;
  grid?: string;
  reserved: number;
  revision: number;
  recovery: number;
  likes: string[];
  pending: { id: string; name: string; size: number; album: string }[];
};
type Snapshot = {
  profile?: Profile;
  revision?: number;
  albums: Album[];
  circles: Circle[];
  media: Media[];
  next?: string;
  unchanged?: boolean;
};
export class CloudError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}
export async function api<T = unknown>(
  route: string,
  payload?: unknown,
  headers: Record<string, string> = {},
): Promise<T> {
  if (!cloud) throw Error("Cloud service unavailable.");
  const binary = payload instanceof Blob;
  const r = await fetch("/api/" + route, {
    method: binary ? "PUT" : payload === undefined ? "GET" : "POST",
    cache: "no-store",
    redirect: "error",
    credentials: "same-origin",
    headers: {
      "X-AlbumDays": "1",
      "Content-Type": binary ? "application/octet-stream" : "application/json",
      ...headers,
    },
    body: binary ? payload : JSON.stringify(payload),
    signal: AbortSignal.timeout(binary ? 180000 : 45000),
    keepalive: route === "me/signature",
  });
  const data = await r.json().catch(() => null);
  if (!r.ok || !data)
    throw new CloudError(
      data?.error || "Unable to reach AlbumDays. Check your connection.",
      r.status,
    );
  return data as T;
}
export const ownerApi = <T = unknown>(path: string, data?: unknown) =>
  api<T>("me/" + path, data);
export function guestPath() {
  if (!location.pathname.includes("/guest/")) return "";
  const q = new URLSearchParams(location.search),
    id = q.get("album");
  if (!id || !/^[a-f0-9-]{36}$/.test(id)) return "";
  return "g/" + id + "/" + (q.get("mode") === "view" ? "view" : "upload") + "/";
}
let openLink = "";
export function resetGuest() {
  openLink = "";
}
export async function snapshot(since: string) {
  const guest = guestPath(),
    prefix = guest || "me/";
  if (guest && location.href !== openLink) {
    const token = new URLSearchParams(location.hash.slice(1)).get("access");
    if (!token)
      throw new CloudError("Ask the host for an updated invitation.", 403);
    await api(guest + "enter", { token });
    openLink = location.href;
  }
  const data = await api<Snapshot>(
    prefix + "library" + (since ? "?since=" + encodeURIComponent(since) : ""),
  );
  if (data.unchanged) return;
  while (data.next) {
    const more = await api<Snapshot>(
      prefix + "library?after=" + encodeURIComponent(data.next),
    );
    data.media.push(...more.media);
    data.next = more.next;
  }
  const sampleAlbums = new Map(
    data.albums.filter((a) => a.sampleRef).map((a) => [a.id, a.sampleRef!]),
  );
  data.albums = data.albums.filter((a) => !a.sampleRef);
  const stars = new Set(data.profile?.likes);
  const items = data.media.map((m) => {
    const remote = "/api/" + prefix + "files/" + m.id;
    return {
      ...m,
      album: sampleAlbums.get(m.album) || m.album,
      remote,
      thumb: remote + "/thumb",
    };
  });
  if (!guest) {
    const active = new Set(items.filter((m) => !m.trashedAt).map((m) => m.id));
    for (const book of data.albums)
      if (book.cover && !active.has(book.cover)) delete book.cover;
  }
  const hidden = new Set(
    data.albums.filter((a) => a.trashedAt).map((a) => a.id),
  );
  const all: Media[] = [
    ...items,
    ...(guest
      ? []
      : examples.map((m) => ({ ...m, favorite: stars.has(m.id) }))),
  ];
  if (guest.endsWith("/upload/") && data.albums[0]?.cover) {
    const a = data.albums[0];
    all.push({
      id: a.cover!,
      album: a.id,
      name: "Album cover",
      thumb: "/api/" + prefix + "files/" + a.cover + "/thumb",
      type: "image/jpeg",
      size: 0,
      date: 0,
      by: "",
    });
  }
  all.sort((a, b) => b.date - a.date);
  return {
    profile: data.profile,
    revision: guest
      ? String(data.revision)
      : data.profile!.id + "." + data.profile!.revision,
    name: data.profile?.name || "",
    circles: data.circles || [],
    albums: data.albums
      .filter((a) => !a.trashedAt)
      .sort((a, b) => b.date.localeCompare(a.date)),
    removedAlbums: data.albums
      .filter((a) => a.trashedAt)
      .sort((a, b) => b.trashedAt! - a.trashedAt!),
    media: all.filter((m) => !m.trashedAt && !hidden.has(m.album)),
    trash: all
      .filter((m) => m.trashedAt || hidden.has(m.album))
      .sort((a, b) => (b.trashedAt || 0) - (a.trashedAt || 0)),
  };
}
export async function passkey(
  mode: "create" | "signin" | "recover" | "add",
  code = "",
) {
  const { startRegistration, startAuthentication } =
    await import("@simplewebauthn/browser");
  const headers: Record<string, string> =
    mode === "recover" ? { "X-AlbumDays-Recovery": code.trim() } : {};
  const path = "auth/passkey/";
  if (mode === "signin") {
    const response = await startAuthentication({
      optionsJSON: await api(path + "generate-authenticate-options"),
    });
    await api(path + "verify-authentication", { response });
  } else {
    const response = await startRegistration({
      optionsJSON: await api(
        path + "generate-register-options",
        undefined,
        headers,
      ),
    }).catch((e: unknown) => {
      if (
        e instanceof Error &&
        (("code" in e &&
          e.code === "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED") ||
          e.name === "InvalidStateError")
      ) {
        throw Error(
          "This device already has a passkey for this account. Choose a different device or security key.",
        );
      }
      throw e;
    });
    await api(
      path + "verify-registration",
      { response, createSession: mode !== "add", name: "AlbumDays" },
      headers,
    );
  }
}
const chunk = 8388608;
async function hash(bytes: ArrayBuffer) {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (v) =>
    v.toString(16).padStart(2, "0"),
  ).join("");
}
async function retry<T>(action: () => Promise<T>) {
  for (let i = 0; ; i++)
    try {
      return await action();
    } catch (e) {
      if (i >= 2 || (e instanceof CloudError && e.status < 500)) throw e;
      await new Promise((r) => setTimeout(r, 700 * 2 ** i));
    }
}
async function previews(file: File) {
  const el = file.type.startsWith("video/")
    ? document.createElement("video")
    : new Image();
  const url = URL.createObjectURL(file);
  try {
    await new Promise<void>((ok, no) => {
      const timer = setTimeout(() => no(Error("Preview timed out.")), 30000);
      const ready = () => {
        clearTimeout(timer);
        ok();
      };
      el.onerror = () => {
        clearTimeout(timer);
        no(Error("Cannot open this file. Check the format."));
      };
      if (el instanceof HTMLVideoElement) {
        el.muted = true;
        el.playsInline = true;
        el.preload = "auto";
        el.onloadeddata = ready;
      } else el.onload = ready;
      el.src = url;
    });
    const [w, h] =
      el instanceof HTMLVideoElement
        ? [el.videoWidth, el.videoHeight]
        : [el.naturalWidth, el.naturalHeight];
    if (!w || !h) throw Error("Unable to read this file.");
    async function render(size: number, max: number): Promise<Blob> {
      const canvas = document.createElement("canvas"),
        scale = Math.min(1, size / Math.max(w, h));
      canvas.width = Math.max(1, Math.round(w * scale));
      canvas.height = Math.max(1, Math.round(h * scale));
      canvas.getContext("2d")!.drawImage(el, 0, 0, canvas.width, canvas.height);
      const b = await new Promise<Blob>((ok, no) =>
        canvas.toBlob(
          (v) => (v ? ok(v) : no(Error("Preview failed."))),
          "image/jpeg",
          0.9,
        ),
      );
      if (b.size > max) return render(size * 0.75, max);
      return b;
    }
    const thumb = await render(640, 500000),
      preview = await render(1920, 2000000);
    return { length: thumb.size, bytes: new Blob([thumb, preview]) };
  } finally {
    URL.revokeObjectURL(url);
    if (el instanceof HTMLVideoElement) {
      el.removeAttribute("src");
      el.load();
    }
  }
}
type Receipt = {
  id: string;
  next: number;
  done?: boolean;
  duplicate?: boolean;
  trashed?: boolean;
};
export async function transfer(
  file: File,
  album: string,
  by: string,
  guest = false,
  legacy?: Media,
  progress?: (value: number) => void,
) {
  validate(file, 0);
  const prefix = guest ? guestPath() : "me/";
  if (!prefix || (guest && !prefix.endsWith("/upload/")))
    throw Error("Uploads are unavailable here.");
  const parts: string[] = [];
  for (let offset = 0; offset < file.size; offset += chunk)
    parts.push(await hash(await readBytes(file.slice(offset, offset + chunk))));
  const digest = await hash(new TextEncoder().encode(parts.join("")).buffer);
  const p = await previews(file);
  const storageKey = "ad-resume:" + album + ":" + digest;
  let secret: string = crypto.randomUUID();
  try {
    secret = localStorage.getItem(storageKey) || secret;
    localStorage.setItem(storageKey, secret);
  } catch {}
  const headers = { "X-Upload-Key": secret };
  const receipt = await retry(() =>
    api<Receipt>(prefix + "uploads", {
      name: file.name,
      size: file.size,
      type: file.type,
      album,
      by,
      digest,
      previewSize: p.bytes.size,
      secret,
      legacy: legacy
        ? {
            id: legacy.id,
            by: legacy.by,
            source: legacy.source || "library",
            date: legacy.date,
            favorite: !!legacy.favorite,
            trashedAt: legacy.trashedAt,
          }
        : undefined,
    }),
  );
  const base = prefix + "uploads/" + receipt.id + "/";
  if (!receipt.done && !receipt.duplicate) {
    for (let i = receipt.next; i < parts.length; i++) {
      await retry(() =>
        api(base + "part/" + i, file.slice(i * chunk, (i + 1) * chunk), {
          ...headers,
          "X-Part-Hash": parts[i],
        }),
      );
      progress?.(Math.round((95 * (i + 1)) / parts.length));
    }
    await retry(() =>
      api(base + "finish", p.bytes, {
        ...headers,
        "X-Thumb-Length": String(p.length),
      }),
    );
  }
  try {
    localStorage.removeItem(storageKey);
  } catch {}
  if (receipt.trashed) throw Error("Already in Trash. Restore it there.");
  progress?.(100);
  return receipt;
}
export async function upload(
  file: File,
  album: string,
  by: string,
  draft?: Album,
  guest = false,
  progress?: (value: number) => void,
) {
  const version = draft?.version;
  const sample = demos.find((x) => x.id === album);
  if (sample) {
    if (guest) throw Error("Choose a personal album to collect files.");
    album = (await ownerApi<{ id: string }>("sample", { sample: sample.id }))
      .id;
  }
  const result = await transfer(file, album, by, guest, undefined, progress);
  if (draft) await ownerApi("album", { ...draft, version, cover: result.id });
  else if (result.duplicate) throw Error("Duplicate skipped");
}
