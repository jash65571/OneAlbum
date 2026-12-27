"use client";
import {
  type Album,
  type Circle,
  type Media,
  examples,
  demos,
  readBytes,
} from "./model";
import { asBlob, legacyDb, download, refresh } from "./store";
import { ownerApi, transfer } from "./cloud";
import { preferredShape } from "./qr-art";
type Manifest = {
  format: "AlbumDays/1";
  albums: Album[];
  circles: Circle[];
  media: Media[];
  likes: string[];
  profile: { name: string; theme?: string; grid?: string };
};
const magic = "ALBUMDAYS1\n";
export async function backup(progress: (s: string) => void) {
  const db = await legacyDb();
  try {
    const tx = db.transaction(["albums", "circles", "media", "files", "likes"]);
    const [albums, circles, media, likes] = await Promise.all(
      ["albums", "circles", "media", "likes"].map((s) =>
        tx.objectStore(s).getAll(),
      ),
    );
    const payload: Blob[] = [];
    const metadata: Media[] = [];
    for (const m of media) {
      const file = await tx.objectStore("files").get(m.id);
      if (!file)
        throw Error("A local file is missing. Keep this browser library.");
      const blob = asBlob(file);
      if (blob.size !== m.size)
        throw Error("A file is incomplete. Keep this browser library.");
      payload.push(blob);
      const { thumb, url, remote, poster, ...item } = m;
      metadata.push({ ...item, favorite: likes.includes(item.id) });
      progress("Preparing " + payload.length + " of " + media.length);
    }
    await tx.done;
    const manifest: Manifest = {
      format: "AlbumDays/1",
      albums: albums.map((a) => ({
        ...a,
        shape: preferredShape(a.id, a.type),
      })),
      circles,
      media: metadata,
      likes: likes.filter((id) => examples.some((x) => x.id === id)),
      profile: {
        name: localStorage.getItem("oa-name") || "",
        theme: localStorage.getItem("oa-theme") || undefined,
        grid: localStorage.getItem("oa-grid") || undefined,
      },
    };
    const json = new Blob([JSON.stringify(manifest)]);
    const blob = new Blob(
      [magic, String(json.size).padStart(10, "0"), json, ...payload],
      { type: "application/octet-stream" },
    );
    download(
      blob,
      "AlbumDays-" + new Date().toISOString().slice(0, 10) + ".albumdays",
    );
    progress(
      "Download started. Keep this private file safe until you verify the import.",
    );
  } finally {
    db.close();
  }
}
export async function readBackup(file: File) {
  const pre = await file.slice(0, magic.length + 10).text(),
    length = Number(pre.slice(magic.length));
  if (
    !pre.startsWith(magic) ||
    !Number.isSafeInteger(length) ||
    length <= 0 ||
    length > 16000000
  )
    throw Error("Choose an AlbumDays backup.");
  const offset = pre.length + length;
  const manifest: Manifest = JSON.parse(
    await file.slice(pre.length, offset).text(),
  );
  if (
    manifest.format !== "AlbumDays/1" ||
    !Array.isArray(manifest.albums) ||
    !Array.isArray(manifest.media) ||
    !Array.isArray(manifest.circles) ||
    !Array.isArray(manifest.likes)
  )
    throw Error("Invalid library.");
  const ids = new Set([...manifest.albums, ...demos].map((a) => a.id));
  let end = offset;
  const files = new Map<string, File>();
  for (const m of manifest.media) {
    if (
      !ids.has(m.album) ||
      files.has(m.id) ||
      !Number.isSafeInteger(m.size) ||
      m.size <= 0 ||
      m.size > 1e9
    )
      throw Error("Invalid file record.");
    files.set(
      m.id,
      new File([file.slice(end, end + m.size)], m.name, { type: m.type }),
    );
    end += m.size;
  }
  if (end !== file.size) throw Error("This backup is incomplete.");
  return { manifest, files };
}
export async function migrate(file: File, progress: (s: string) => void) {
  const { manifest: m, files } = await readBackup(file);
  const groups = new Map<string, string>();
  for (const c of m.circles)
    groups.set(c.id, (await ownerApi<{ id: string }>("import-circle", c)).id);
  let done = 0;
  for (const a of [...m.albums, ...demos]) {
    const items = m.media.filter((x) => x.album === a.id);
    const sample = demos.some((d) => d.id === a.id);
    if (sample && !items.length) continue;
    const saved = sample
      ? await ownerApi<{ id: string; imported?: number }>("sample", {
          sample: a.id,
        })
      : await ownerApi<{ id: string; imported: number }>("import-album", {
          ...a,
          circle: a.circle ? groups.get(a.circle) : undefined,
        });
    if (saved.imported === 2) {
      done += items.length;
      continue;
    }
    let cover: string | undefined;
    for (const item of items) {
      progress(
        "Importing " + (done + 1) + " of " + m.media.length + " · " + a.name,
      );
      const result = await transfer(
        files.get(item.id)!,
        saved.id,
        item.by || "Guest",
        false,
        item,
      );
      if (item.id === a.cover) cover = result.id;
      done++;
    }
    if (!sample)
      await ownerApi("import-finish", {
        id: saved.id,
        cover,
        trashedAt: a.trashedAt,
      });
  }
  if (m.likes.length)
    await ownerApi("favorites", { ids: [], samples: m.likes, value: true });
  await ownerApi("preferences", m.profile);
  await refresh(true);
  progress(
    "Import finished. Check your albums, favorites and Trash before removing any local copies.",
  );
}
