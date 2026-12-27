"use client";
import {
  type Album,
  type Circle,
  type Media,
  examples,
  demos,
  readBytes,
} from "./model";
import {
  asBlob,
  legacyDb,
  download,
  refresh,
  streamOriginal,
  outputFile,
  useStore,
} from "./store";
import { ownerApi, transfer, hash, chunk, retry } from "./cloud";
import { preferredShape } from "./qr-art";
type Manifest = {
  format: "AlbumDays/1" | "AlbumDays/2";
  albums: Album[];
  circles: Circle[];
  media: Media[];
  likes: string[];
  profile: { name: string; theme?: string; grid?: string };
};
const magic = "ALBUMDAYS1\n";
const cloudMagic = "ALBUMDAYS2\n";
type Tell = (status: string) => void;
const encode = (s: string) => new TextEncoder().encode(s);
const invalid = "This backup is damaged or incomplete. No files were imported.";
const maxManifest = 32000000;

// One archive is one import namespace. Repeating the same archive after a
// disconnect resumes that import. Another export gets new internal IDs.
export async function exportCloud(progress: Tell) {
  const state = useStore.getState(),
    profile = state.profile;
  if (!profile || !state.revision || state.error || state.syncIssue)
    throw Error("Reconnect to your library first.");
  const records = [...state.media, ...state.trash].filter((m) =>
    m.remote?.startsWith("/api/me/"),
  );
  if (profile.pending.length)
    throw Error("Finish or cancel your pending uploads before backing up.");
  const keys = new Map<string, string>();
  function key(old: string) {
    if (demos.some((d) => d.id === old)) return old;
    if (!keys.has(old)) keys.set(old, crypto.randomUUID());
    return keys.get(old)!;
  }
  const m: Manifest = {
    format: "AlbumDays/2",
    albums: [...state.albums, ...state.removedAlbums].map((a) => ({
      id: key(a.id),
      name: a.name,
      type: a.type,
      date: a.date,
      cloth: a.cloth,
      print: a.print,
      place: a.place,
      host: a.host,
      shape: a.shape,
      review: a.review,
      uploadsPaused: a.uploadsPaused,
      trashedAt: a.trashedAt,
      circle: a.circle ? key(a.circle) : undefined,
      cover: a.cover ? key(a.cover) : undefined,
    })),
    circles: state.circles.map((c) => ({
      id: key(c.id),
      name: c.name,
      color: c.color ?? undefined,
    })),
    media: records.map((f) => ({
      id: key(f.id),
      album: key(f.album),
      type: f.type,
      by: f.by,
      source: f.source,
      size: f.size,
      date: f.date,
      name: f.name,
      digest: f.digest,
      note: f.note,
      favorite: !!f.favorite,
      trashedAt: f.trashedAt,
      held: !!f.held,
    })),
    likes: profile.likes,
    profile: {
      name: profile.name,
      theme: profile.theme ?? undefined,
      grid: profile.grid ?? undefined,
    },
  };
  const json = encode(JSON.stringify(m));
  if (json.length > maxManifest || m.media.some((f) => !f.digest))
    throw Error("Library details unavailable. Refresh and try again.");
  const total = records.reduce((sum, m) => sum + m.size, 0) + json.byteLength;
  const target = await outputFile(
    "AlbumDays-" + new Date().toISOString().slice(0, 10) + ".albumdays",
    total,
    "application/octet-stream",
  );
  try {
    const header = encode(
      cloudMagic +
        String(json.length).padStart(10, "0") +
        (await hash(json.buffer)),
    );
    target.add(header);
    target.add(json);
    for (const [i, f] of records.entries()) {
      progress("Verifying original " + (i + 1) + " of " + records.length);
      await streamOriginal(f, async (data) => {
        target.add(data);
        await target.drain();
      });
    }
    const latest = await ownerApi<{ unchanged?: boolean }>(
      "library?since=" + encodeURIComponent(state.revision),
    );
    if (!latest.unchanged)
      throw Error(
        "Your library changed during export. Try again to save a consistent copy.",
      );
    const saved = await target.finish();
    progress(
      saved
        ? "Backup saved and verified. Keep the file private."
        : "Download started. Choose the saved backup to verify it without importing.",
    );
  } catch (e) {
    await target.abort();
    throw e;
  }
}

async function verifyFiles(
  m: Manifest,
  files: Map<string, File>,
  progress: Tell,
) {
  for (const [i, entry] of m.media.entries()) {
    progress("Checking file " + (i + 1) + " of " + m.media.length);
    const f = files.get(entry.id)!;
    const parts: string[] = [];
    for (let off = 0; off < f.size; off += chunk)
      parts.push(await hash(await readBytes(f.slice(off, off + chunk))));
    if ((await hash(encode(parts.join("")).buffer)) !== entry.digest)
      throw Error(invalid);
  }
}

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
export async function readBackup(file: File, progress: Tell = () => {}) {
  const pre = await file.slice(0, magic.length + 10).text(),
    length = Number(pre.slice(magic.length));
  if (
    (!pre.startsWith(magic) && !pre.startsWith(cloudMagic)) ||
    !Number.isSafeInteger(length) ||
    length <= 0 ||
    length > maxManifest
  )
    throw Error("Choose an AlbumDays backup.");
  const v2 = pre.startsWith(cloudMagic);
  const start = pre.length + (v2 ? 64 : 0),
    offset = start + length;
  const bytes = await readBytes(file.slice(start, offset));
  if (
    bytes.byteLength !== length ||
    (v2 && (await hash(bytes)) !== (await file.slice(pre.length, start).text()))
  )
    throw Error(invalid);
  const manifest: Manifest = JSON.parse(new TextDecoder().decode(bytes));
  if (
    manifest.format !== (v2 ? "AlbumDays/2" : "AlbumDays/1") ||
    !manifest.profile ||
    typeof manifest.profile !== "object" ||
    !Array.isArray(manifest.albums) ||
    !Array.isArray(manifest.media) ||
    !Array.isArray(manifest.circles) ||
    !Array.isArray(manifest.likes) ||
    manifest.media.length > 10000 ||
    manifest.albums.length > 1000 ||
    manifest.circles.length > 500
  )
    throw Error("Invalid library.");
  const ids = new Set([...manifest.albums, ...demos].map((a) => a.id));
  let end = offset;
  const files = new Map<string, File>();
  const links = new Set(manifest.circles.map((c) => c.id));
  if (
    ids.size !== manifest.albums.length + demos.length ||
    links.size !== manifest.circles.length ||
    manifest.albums.some((a) => a.circle && !links.has(a.circle))
  )
    throw Error(invalid);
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
  if (v2) await verifyFiles(manifest, files, progress);
  return { manifest, files };
}
export async function migrate(file: File, progress: (s: string) => void) {
  const { manifest: m, files } = await readBackup(file, progress);
  const add = <T>(path: string, body: unknown) =>
    retry(() => ownerApi<T>(path, body));
  const groups = new Map<string, string>();
  for (const c of m.circles)
    groups.set(c.id, (await add<{ id: string }>("import-circle", c)).id);
  let done = 0;
  for (const a of [...m.albums, ...demos]) {
    const items = m.media.filter((x) => x.album === a.id);
    const sample = demos.some((d) => d.id === a.id);
    if (sample && !items.length) continue;
    const saved = sample
      ? await add<{ id: string; imported?: number }>("sample", {
          sample: a.id,
        })
      : await add<{ id: string; imported: number }>("import-album", {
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
      await add("import-finish", {
        id: saved.id,
        cover,
        trashedAt: a.trashedAt,
      });
  }
  if (m.likes.length)
    await add("favorites", { ids: [], samples: m.likes, value: true });
  await add("preferences", m.profile);
  await refresh(true);
  progress(
    "Import finished. Check your albums, favorites and Trash before removing any local copies.",
  );
}
