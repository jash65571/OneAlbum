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
  plan?: {
    sku: import("./plans").Sku;
    total: number;
    book: number;
    album: string | null;
    until: number;
  } | null;
  restricted?: boolean;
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
  delta?: boolean;
};
export class CloudError extends Error {
  constructor(
    message: string,
    public status: number,
    public wait = 0,
  ) {
    super(message);
  }
}
let currentLibrary = "";
export function bindLibrary(id = "") {
  currentLibrary = id;
}
export async function api<T = unknown>(
  route: string,
  payload?: unknown,
  headers: Record<string, string> = {},
  signal?: AbortSignal,
): Promise<T> {
  if (!cloud) throw Error("Cloud service unavailable.");
  const binary = payload instanceof Blob;
  const timeout = AbortSignal.timeout(binary ? 300000 : 45000);
  const r = await fetch("/api/" + route, {
    method: binary ? "PUT" : payload === undefined ? "GET" : "POST",
    cache: "no-store",
    redirect: "error",
    credentials: "same-origin",
    headers: {
      "X-AlbumDays": "1",
      ...(route.startsWith("me/") && currentLibrary
        ? { "X-AlbumDays-Library": currentLibrary }
        : {}),
      "Content-Type": binary ? "application/octet-stream" : "application/json",
      ...headers,
    },
    body: binary ? payload : JSON.stringify(payload),
    signal: signal
      ? typeof AbortSignal.any === "function"
        ? AbortSignal.any([signal, timeout])
        : signal
      : timeout,
    keepalive: route === "me/signature",
  });
  const data = await r.json().catch(() => null);
  if (!r.ok || !data)
    throw new CloudError(
      data?.error || "Unable to reach AlbumDays. Check your connection.",
      r.status,
      Number(r.headers.get("Retry-After")) || 0,
    );
  return data as T;
}
export const ownerApi = <T = unknown>(
  path: string, data?: unknown, headers: Record<string, string> = {},
) => api<T>("me/" + path, data, headers);
export function guestPath() {
  if (!location.pathname.includes("/guest/")) return "";
  const q = new URLSearchParams(location.search),
    id = q.get("album");
  if (!id || !/^[a-f0-9-]{36}$/.test(id)) return "";
  return (
    "g/" +
    id +
    "/" +
    (q.get("mode") === "preview"
      ? "preview"
      : q.get("mode") === "view"
        ? "view"
        : "upload") +
    "/"
  );
}
let openLink = "";
export function resetGuest() {
  openLink = "";
}
export async function snapshot(
  since: string,
  previous?: { media: Media[]; trash: Media[] },
) {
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
    prefix + "library" + (!since ? "" : guest ? "?since=" + encodeURIComponent(since) : previous ? "?delta=1" : ""),
    undefined,
    !guest && since ? { "X-AlbumDays-Revision": since } : {},
  );
  if (data.unchanged) return;
  while (data.next) {
    const more = await api<Snapshot>(
      prefix + "library?after=" + encodeURIComponent(data.next),
      undefined,
      !guest ? { "X-AlbumDays-Library": data.profile!.id } : {},
    );
    data.media.push(...more.media);
    data.next = more.next;
  }
  const sampleAlbums = new Map(
    data.albums.filter((a) => a.sampleRef).map((a) => [a.id, a.sampleRef!]),
  );
  data.albums = data.albums.filter((a) => !a.sampleRef);
  const stars = new Set(data.profile?.likes);
  const items: Media[] = data.media.map((m) => {
    const remote = "/api/" + prefix + "files/" + m.id;
    return {
      ...m,
      album: sampleAlbums.get(m.album) || m.album,
      remote,
      thumb: m.failed ? undefined : remote + "/thumb",
    };
  });
  if (!guest) {
    if (data.delta && previous) {
      const updated = new Set(items.map((m) => m.id));
      for (const m of [...previous.media, ...previous.trash])
        if (m.remote?.startsWith("/api/me/") && !updated.has(m.id))
          items.push(m);
    }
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
export const chunk = 8388608;
export async function hash(bytes: ArrayBuffer) {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (v) =>
    v.toString(16).padStart(2, "0"),
  ).join("");
}
export type TransferControl = {
  claimed?: Set<string>;
  signal?: AbortSignal;
  status?: (text: string) => void;
};
export function waitFor(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    signal?.throwIfAborted();
    const done = () => {
      clearTimeout(timer);
      window.removeEventListener("online", done);
      signal?.removeEventListener("abort", abort);
      resolve();
    };
    const abort = () => {
      reject(signal?.reason);
      done();
    };
    const timer = setTimeout(done, ms);
    signal?.addEventListener("abort", abort, { once: true });
    if (!navigator.onLine)
      window.addEventListener("online", done, { once: true });
  });
}
export async function retry<T>(
  action: () => Promise<T>,
  ctrl: TransferControl = {},
) {
  for (let i = 0; ; i++) {
    ctrl.signal?.throwIfAborted();
    try {
      return await action();
    } catch (e) {
      ctrl.signal?.throwIfAborted();
      const http = e instanceof CloudError ? e : undefined;
      if (
        i >= 4 ||
        (http &&
          (http.wait > 65 ||
            (http.status < 500 &&
              http.status !== 408 &&
              http.status !== 429 &&
              !(http.status === 409 && http.wait))))
      )
        throw e;
      const delay = http?.wait
        ? http.wait * 1000
        : Math.round(700 * 2 ** i + Math.random() * 350);
      ctrl.status?.(
        navigator.onLine
          ? "Retrying in " + Math.ceil(delay / 1000) + "s"
          : "Waiting for connection",
      );
      await waitFor(navigator.onLine ? delay : 60000, ctrl.signal);
    }
  }
}
type Receipt = {
  playback?: number;
  playable?: boolean;
  failed?: boolean;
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
  ctrl: TransferControl = {},
) {
  validate(file, 0);
  const prefix = guest ? guestPath() : "me/";
  if (!prefix || (guest && !prefix.endsWith("/upload/")))
    throw Error("Uploads are unavailable here.");
  const signal = ctrl.signal;
  const parts: string[] = [];
  const status = (label: string) => ctrl.status?.(label);
  status("Checking original");
  for (let offset = 0; offset < file.size; offset += chunk) {
    signal?.throwIfAborted();
    parts.push(await hash(await readBytes(file.slice(offset, offset + chunk))));
    progress?.(Math.round((5 * parts.length) / Math.ceil(file.size / chunk)));
  }
  const digest = await hash(new TextEncoder().encode(parts.join("")).buffer);
  if (ctrl.claimed?.has(digest)) throw Error("Duplicate skipped");
  ctrl.claimed?.add(digest);
  status("Preparing preview");
  signal?.throwIfAborted();
  const p = await (await import("./previews")).previews(file);
  signal?.throwIfAborted();
  const storageKey = "ad-resume:" + album + ":" + digest;
  let secret: string = crypto.randomUUID();
  try {
    secret = localStorage.getItem(storageKey) || secret;
    localStorage.setItem(storageKey, secret);
  } catch {}
  const headers = { "X-Upload-Key": secret };
  const receipt = await retry(
    () =>
      api<Receipt>(
        prefix + "uploads",
        {
          name: file.name,
          size: file.size,
          type: file.type,
          album,
          by,
          digest,
          previewSize: p.bytes.size,
          info: p.info,
          failed: p.failed,
          playback: 0,
          secret,
          legacy: legacy
            ? {
                id: legacy.id,
                by: legacy.by,
                source: legacy.source || "library",
                date: legacy.date,
                favorite: !!legacy.favorite,
                held: !!legacy.held,
                note: legacy.note,
                trashedAt: legacy.trashedAt,
              }
            : undefined,
        },
        {},
        signal,
      ),
    ctrl,
  );
  const base = prefix + "uploads/" + receipt.id + "/";
  if (!receipt.done && !receipt.duplicate) {
    for (let i = receipt.next; i < parts.length; i++) {
      status("Uploading");
      await retry(
        () =>
          api(
            base + "part/" + i,
            file.slice(i * chunk, (i + 1) * chunk),
            {
              ...headers,
              "X-Part-Hash": parts[i],
            },
            signal,
          ),
        ctrl,
      );
      progress?.(
        5 + Math.round((85 * Math.min(file.size, (i + 1) * chunk)) / file.size),
      );
    }
    const seconds = p.info.seconds;
    if (
      file.type.startsWith("video/") &&
      seconds &&
      seconds <= 600 &&
      !receipt.playable
    ) {
      status("Optimizing playback");
      try {
        const copy = await (
          await import("./convert")
        ).playbackCopy(file, seconds, signal, (percent) =>
          status("Optimizing playback · " + percent + "%"),
        );
        if (copy && receipt.playback === copy.size) {
          // Resume short copies reserved by the previous release.
          await retry(
            () => api(base + "playback", copy, headers, signal),
            ctrl,
          );
        } else if (copy && !receipt.playback) {
          for (let off = 0; off < copy.size; off += chunk) {
            signal?.throwIfAborted();
            const piece = copy.slice(off, off + chunk);
            const h = {
              ...headers,
              "X-Playback-Size": String(copy.size),
              "X-Part-Hash": await hash(await readBytes(piece)),
            };
            status("Sending video preview");
            await retry(
              () => api(base + "playback/" + off / chunk, piece, h, signal),
              ctrl,
            );
          }
        }
      } catch {
        signal?.throwIfAborted();
      }
    }
    status("Verifying");
    await retry(
      () =>
        api(
          base + "finish",
          p.bytes,
          {
            ...headers,
            "X-Thumb-Length": String(p.length),
          },
          signal,
        ),
      ctrl,
    );
  }
  try {
    localStorage.removeItem(storageKey);
  } catch {}
  if (receipt.trashed) throw Error("Already in Trash. Restore it there.");
  progress?.(100);
  return { ...receipt, failed: p.failed };
}
export async function upload(
  file: File,
  album: string,
  by: string,
  draft?: Album,
  guest = false,
  progress?: (value: number) => void,
  ctrl: TransferControl = {},
) {
  const version = draft?.version;
  const sample = demos.find((x) => x.id === album);
  if (sample) {
    if (guest) throw Error("Choose a personal album to collect files.");
    album = (await ownerApi<{ id: string }>("sample", { sample: sample.id }))
      .id;
  }
  const result = await transfer(
    file,
    album,
    by,
    guest,
    undefined,
    progress,
    ctrl,
  );
  if (draft) await ownerApi("album", { ...draft, version, cover: result.id });
  else if (result.duplicate) throw Error("Duplicate skipped");
  return result.failed ? "Original saved · No preview" : "Added";
}
