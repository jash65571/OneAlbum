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
import { writer, envelopeSize, type Source } from "./backup-privacy";
import { z } from "zod";
import {
  importAlbum,
  circleInput,
  importMedia,
  profile,
  uid,
  label,
  mime,
  sampleLikes,
} from "./records";
import { mediaNameAllowed } from "./media-name";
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
export async function exportCloud(progress: Tell, password?: string) {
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
  const plainSize = total + 85;
  const target = await outputFile(
    "AlbumDays-" +
      new Date().toISOString().slice(0, 10) +
      (password !== undefined ? "-protected" : "") +
      ".albumdays",
    password !== undefined ? envelopeSize(plainSize) : plainSize,
    "application/octet-stream",
  );
  try {
    const header = encode(
      cloudMagic +
        String(json.length).padStart(10, "0") +
        (await hash(json.buffer)),
    );
    if (password !== undefined)
      progress("Protecting your backup on this device…");
    const sink = await writer(target, plainSize, password);
    await sink.write(header);
    await sink.write(json);
    for (const [i, f] of records.entries()) {
      progress("Verifying original " + (i + 1) + " of " + records.length);
      await streamOriginal(f, async (data) => {
        await sink.write(data);
      });
    }
    await sink.end();
    const latest = await ownerApi<{ unchanged?: boolean }>(
      "library", undefined, {
        "X-AlbumDays-Revision": state.revision,
        "X-AlbumDays-Library": profile.id,
      },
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
  files: Map<string, number>,
  source: Source,
  progress: Tell,
) {
  for (const [i, entry] of m.media.entries()) {
    progress("Checking file " + (i + 1) + " of " + m.media.length);
    const start = files.get(entry.id)!;
    const parts: string[] = [];
    for (let off = 0; off < entry.size; off += chunk)
      parts.push(
        await hash(
          await readBytes(
            await source.read(
              start + off,
              start + Math.min(entry.size, off + chunk),
            ),
          ),
        ),
      );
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
// Parse a bounded list one item at a time. A malformed manifest must fail
// before creating a circle, an album or a transfer, even with a valid checksum.
const savedAlbum = importAlbum.extend({
  trashedAt: z.int().positive().optional(),
});
const savedMedia = importMedia
  .extend({
    name: label(255),
    type: mime,
    size: z.int().positive().max(1e9),
    source: importMedia.shape.source.default("library"),
    favorite: z.boolean().default(false),
    album: z.union([
      uid,
      z.string().refine((id) => demos.some((d) => d.id === id)),
    ]),
    digest: z
      .string()
      .regex(/^[0-9a-f]{64}$/)
      .optional(),
  })
  .refine((item) => mediaNameAllowed(item.name, item.type));
function records<T>(schema: z.ZodType<T>, items: unknown, limit: number) {
  if (!Array.isArray(items) || items.length > limit) throw Error(invalid);
  return items.map((item) => schema.parse(item));
}
function parseManifest(bytes: ArrayBuffer, v2: boolean): Manifest {
  try {
    const raw = JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(bytes),
    );
    const format = v2 ? "AlbumDays/2" : "AlbumDays/1";
    if (
      raw.format !== format ||
      !Array.isArray(raw.likes) ||
      raw.likes.length > 100
    )
      throw Error(invalid);
    const settings = profile.parse(raw.profile);
    return {
      format,
      albums: records(savedAlbum, raw.albums, 1000),
      circles: records(circleInput, raw.circles, 500),
      media: records(savedMedia, raw.media, 10000),
      profile: { ...settings, name: settings.name ?? "" },
      likes: sampleLikes.parse(raw.likes),
    };
  } catch {
    throw Error(invalid);
  }
}
export async function readBackup(file: Source, progress: Tell = () => {}) {
  const pre = await (await file.read(0, magic.length + 10)).text(),
    length = Number(pre.slice(magic.length));
  if (
    (!pre.startsWith(magic) && !pre.startsWith(cloudMagic)) ||
    !/^\d{10}$/.test(pre.slice(magic.length)) ||
    !Number.isSafeInteger(length) ||
    length <= 0 ||
    length > maxManifest
  )
    throw Error("Choose an AlbumDays backup.");
  const v2 = pre.startsWith(cloudMagic);
  const start = pre.length + (v2 ? 64 : 0),
    offset = start + length;
  const bytes = await readBytes(await file.read(start, offset));
  if (
    bytes.byteLength !== length ||
    (v2 &&
      (await hash(bytes)) !==
        (await (await file.read(pre.length, start)).text()))
  )
    throw Error(invalid);
  const manifest = parseManifest(bytes, v2);
  const ids = new Set([...manifest.albums, ...demos].map((a) => a.id));
  let end = offset;
  const files = new Map<string, number>();
  const links = new Set(manifest.circles.map((c) => c.id));
  if (
    ids.size !== manifest.albums.length + demos.length ||
    links.size !== manifest.circles.length ||
    manifest.albums.some((a) => a.circle && !links.has(a.circle))
  )
    throw Error(invalid);
  for (const m of manifest.media) {
    if (!ids.has(m.album) || files.has(m.id) || (v2 && !m.digest))
      throw Error("Invalid file record.");
    files.set(m.id, end);
    end += m.size;
  }
  if (end !== file.size) throw Error("This backup is incomplete.");
  if (v2) {
    const folders = new Map(manifest.media.map((m) => [m.id, m.album]));
    if (manifest.albums.some((a) => a.cover && folders.get(a.cover) !== a.id))
      throw Error(invalid);
  }
  if (v2) await verifyFiles(manifest, files, file, progress);
  return { manifest, files };
}
export async function migrate(file: Source, progress: (s: string) => void) {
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
      const start = files.get(item.id)!;
      const result = await transfer(
        new File([await file.read(start, start + item.size)], item.name, {
          type: item.type,
        }),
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
