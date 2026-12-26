import type { Finish } from "./colors";
import { photos, samples } from "./data";
export type Album = {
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
export type Media = {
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
  thumb?: Blob;
  favorite?: boolean;
};
export type Circle = { id: string; name: string; color?: Finish };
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
      [m.name, m.alt, m.by, albums?.get(m.album)?.name].some((t) =>
        t?.toLowerCase().includes(term),
      ),
  );
}
export function safe(name: string) {
  return (
    name
      .replace(/[<>:"/\\|?*\x00-\x1f]/g, "_")
      .replace(/^\.+/, "_")
      .slice(0, 180) || "AlbumDays"
  );
}
export async function same(a: Blob, b: Blob) {
  if (a.size !== b.size) return false;
  for (let i = 0; i < a.size; i += 1048576) {
    const x = new Uint8Array(await a.slice(i, i + 1048576).arrayBuffer()),
      y = new Uint8Array(await b.slice(i, i + 1048576).arrayBuffer());
    if (!x.every((v, j) => v === y[j])) return false;
  }
  return true;
}
export function validate(f: File, total: number) {
  if (
    !/^(image\/(jpeg|png|webp|gif|avif)|video\/(mp4|quicktime|webm))$/.test(
      f.type,
    )
  )
    throw Error("Unsupported format");
  if (!f.size) throw Error("Empty file");
  if (total + f.size > limit) throw Error("1 GB album limit exceeded");
}
