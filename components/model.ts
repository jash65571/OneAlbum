import type { Finish } from "./colors";
import { brand, photos, samples } from "./data";
export type Album = {
  version?: number;
  host?: string;
  shape?: string;
  reserved?: number;
  imported?: number;
  sampleRef?: string;
  trashedAt?: number;
  uploadsPaused?: boolean;
  id: string;
  name: string;
  date: string;
  type: string;
  circle?: string;
  cover?: string;
  cloth?: Finish;
  print?: number;
  place?: string;
  sample?: boolean;
};
export type MediaInfo = {
  width?: number;
  height?: number;
  seconds?: number;
  captured?: string;
  camera?: string;
  fingerprint?: string;
};
export type Media = {
  info?: MediaInfo;
  digest?: string;
  failed?: boolean;
  playable?: boolean;
  mirrored?: boolean;
  note?: string;
  edits?: number;
  trashedAt?: number;
  source?: "guest" | "library";
  id: string;
  album: string;
  name: string;
  by: string;
  size: number;
  type: string;
  date: number;
  alt?: string;
  url?: string;
  poster?: string;
  thumb?: Blob | string;
  remote?: string;
  favorite?: boolean;
};
export type Circle = {
  version?: number;
  id: string;
  name: string;
  color?: Finish;
};
export const types = [
  "Trip",
  "Wedding",
  "Family",
  "Birthday",
  "Friends",
  "Graduation",
  "Concert",
  "Everyday",
  "Other",
];
export const demos: Album[] = samples.map((s) => ({ ...s, sample: true }));
export const examples: Media[] = samples.flatMap((s) => {
  const lisbon = s.id === "lisbon";
  const people = lisbon
    ? ["Inês", "Noah", "Lia", "Daniel", "Rui", "Lua"]
    : ["Alex", "Maya", "Sam", "Maya", "Alex"];
  const frames = lisbon
    ? ([
        15,
        17,
        13,
        "fireworks",
        0,
        1,
        2,
        3,
        4,
        5,
        6,
        7,
        8,
        9,
        10,
        "confetti",
        11,
        12,
        14,
        16,
      ] as const)
    : s.alt.map((_, i) => i);
  return frames.map((frame, i) => {
    const clip = typeof frame === "string";
    const id = clip
      ? frame
      : s.id === "como" && frame === 4
        ? "lake"
        : s.id + frame;
    const name = id + (clip ? ".mp4" : ".webp");
    return {
      id,
      name,
      type: clip ? "video/mp4" : "image/webp",
      album: s.id,
      size: 0,
      alt: clip
        ? frame === "fireworks"
          ? "Fireworks over the river"
          : "Golden confetti falling"
        : s.alt[frame],
      by: people[i % people.length],
      date: Date.parse(s.date + "T14:00:00") - i * 60000,
      url: photos + name,
      poster: clip ? photos + id + ".webp" : undefined,
    };
  });
});
export const limit = 1_000_000_000;
export function bytes(n: number) {
  return n >= 1e9
    ? (n / 1e9).toFixed(2) + " GB"
    : n >= 1e6
      ? (n / 1e6).toFixed(1) + " MB"
      : n
        ? Math.ceil(n / 1000) + " KB"
        : "0 KB";
}
export const kind = (m: Media) =>
  m.type.startsWith("video") ? "Video" : "Photo";
export function select(
  items: Media[],
  filter: string,
  q: string,
  albums?: Map<string, Album>,
) {
  const term = q.trim().toLowerCase();
  return items.filter(
    (m) =>
      (filter === "All" ||
        (filter === "Favorites" ? m.favorite : kind(m) === filter)) &&
      [
        m.name,
        m.alt,
        m.by,
        m.type,
        m.info?.camera,
        m.info?.captured,
        m.note,
        albums?.get(m.album)?.name,
        albums?.get(m.album)?.place,
      ].some((t) => t?.toLowerCase().includes(term)),
  );
}
export function safe(name: string) {
  return (
    name
      .replace(/[<>:"/\\|?*\x00-\x1f]/g, "_")
      .replace(/^\.+/, "_")
      .slice(0, 180) || brand
  );
}
// WebKit on Windows can briefly report NotFoundError for a file the picker
// just returned. Retry only that transient read, never a write or permission
// failure. Never persist an incomplete read.
export async function readBytes(blob: Blob) {
  for (let attempt = 0; ; attempt++) {
    try {
      const bytes = await blob.arrayBuffer();
      if (bytes.byteLength !== blob.size)
        throw new Error("Incomplete file. Choose it again.");
      return bytes;
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "NotFoundError"))
        throw error;
      if (attempt >= 10) throw new Error("File unavailable. Choose it again.");
      await new Promise((resolve) => setTimeout(resolve, (attempt + 1) * 12));
    }
  }
}
export async function copyPhoto(file: File) {
  if (!file.type.startsWith("image/") || file.size > 32 * 1024 * 1024)
    throw new Error("Cannot open file in this browser");
  return new File([await readBytes(file)], file.name, {
    type: file.type,
    lastModified: file.lastModified,
  });
}
export async function same(a: Blob, b: Blob) {
  if (a.size !== b.size) return false;
  for (let i = 0; i < a.size; i += 1048576) {
    const x = new Uint8Array(await readBytes(a.slice(i, i + 1048576))),
      y = new Uint8Array(await readBytes(b.slice(i, i + 1048576)));
    if (!x.every((v, j) => v === y[j])) return false;
  }
  return true;
}
// Some file pickers return no MIME type for WebP and other supported media.
// Preserve explicit types, original bytes, filename and modification time.
const fileTypes = new Map([
  ["jpg", "image/jpeg"],
  ["jpeg", "image/jpeg"],
  ["png", "image/png"],
  ["webp", "image/webp"],
  ["avif", "image/avif"],
  ["gif", "image/gif"],
  ["mp4", "video/mp4"],
  ["webm", "video/webm"],
  ["mov", "video/quicktime"],
  ["m4v", "video/mp4"],
  ["mkv", "video/x-matroska"],
  ["bmp", "image/bmp"],
  ["heic", "image/heic"],
  ["heif", "image/heif"],
  ["hif", "image/heif"],
  ["jfif", "image/jpeg"],
  ...[
    "dng",
    "arw",
    "cr2",
    "cr3",
    "nef",
    "nrw",
    "orf",
    "rw2",
    "raf",
    "pef",
    "srw",
  ].map((x) => [x, "image/x-raw"] as const),
]);
export function typedFile(file: File) {
  const suffix = file.name.match(/\.([a-z0-9]+)$/i)?.[1];
  const type = suffix && fileTypes.get(suffix.toLowerCase());
  if (
    file.type &&
    file.type !== "application/octet-stream" &&
    !(
      (type === "image/x-raw" && file.type.startsWith("image/")) ||
      (type === "video/mp4" && file.type === "video/x-m4v") ||
      (type === "image/jpeg" && file.type === "image/pjpeg")
    )
  )
    return file;
  return type
    ? new File([file], file.name, { type, lastModified: file.lastModified })
    : file;
}
export function validate(f: File, total: number) {
  if (
    !/^(image\/(jpeg|png|webp|gif|avif|heic|heif|x-raw|bmp)|video\/(mp4|quicktime|webm|x-matroska))$/.test(
      f.type,
    )
  )
    throw Error("Unsupported format");
  if (!f.size) throw Error("Empty file");
  if (total + f.size > limit) throw Error("1 GB album limit exceeded");
}
