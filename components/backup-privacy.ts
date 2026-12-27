// Local-only optional envelope around the existing, checksummed v2 archive.
// The clear header is authenticated by every frame. A fresh key is derived
// per export. The frame counter never repeats under the same key.
const marker = "ALBUMDAYSE1\n";
const head = 64,
  frame = 4 * 1024 * 1024,
  tag = 16;
const text = new TextEncoder();
const bad = "Wrong backup password or damaged backup. No files were imported.";
type Bytes = Uint8Array<ArrayBuffer>;
export type Source = {
  size: number;
  read: (start: number, end: number) => Promise<Blob>;
};
type Sink = { add: (data: Bytes) => void; drain: () => Promise<void> };
function assertSize(n: number) {
  if (!Number.isSafeInteger(n) || n < 85 || n > 6_000_000_000) throw Error(bad);
}
export function envelopeSize(n: number) {
  assertSize(n);
  return head + n + Math.ceil(n / frame) * tag;
}
async function derive(password: string, header: Bytes) {
  if (!crypto.subtle)
    throw Error("Use a secure browser to open protected backups.");
  const material = text.encode(password.normalize("NFC"));
  try {
    const key = await crypto.subtle.importKey(
      "raw",
      material,
      "PBKDF2",
      false,
      ["deriveKey"],
    );
    return await crypto.subtle.deriveKey(
      {
        name: "PBKDF2",
        salt: header.slice(12, 44),
        iterations: 600000,
        hash: "SHA-256",
      },
      key,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    );
  } finally {
    material.fill(0);
  }
}
function params(header: Bytes, i: number) {
  const iv = new Uint8Array(12);
  iv.set(header.subarray(44, 52));
  new DataView(iv.buffer).setUint32(8, i);
  return { name: "AES-GCM", iv, additionalData: header, tagLength: 128 };
}
export async function writer(sink: Sink, total: number, password?: string) {
  if (password === undefined)
    return {
      async write(part: Bytes) {
        sink.add(part);
        await sink.drain();
      },
      async end() {},
    };
  if (password.trim().length < 12 || password.length > 256)
    throw Error("Use at least 12 characters for your backup password.");
  assertSize(total);
  const header = crypto.getRandomValues(new Uint8Array(head));
  header.set(text.encode(marker));
  new DataView(header.buffer).setFloat64(52, total);
  const key = await derive(password, header);
  sink.add(header);
  const buffer = new Uint8Array(Math.min(frame, total));
  let pos = 0,
    size = 0,
    index = 0,
    done = false;
  async function flush() {
    if (!pos) return;
    const body = await crypto.subtle.encrypt(
      params(header, index++),
      key,
      buffer.subarray(0, pos),
    );
    buffer.fill(0, 0, pos);
    pos = 0;
    sink.add(new Uint8Array(body));
    await sink.drain();
  }
  return {
    async write(part: Bytes) {
      if (done || (size += part.length) > total)
        throw Error("The library changed. Please export it again.");
      for (let i = 0; i < part.length;) {
        const n = Math.min(buffer.length - pos, part.length - i);
        buffer.set(part.subarray(i, i + n), pos);
        pos += n;
        i += n;
        if (pos === buffer.length) await flush();
      }
    },
    async end() {
      if (done || size !== total)
        throw Error("The backup is incomplete. Please retry.");
      done = true;
      await flush();
    },
  };
}
export async function protectedBackup(file: Blob) {
  return (await file.slice(0, marker.length).text()) === marker;
}
export async function openBackup(
  file: Blob,
  password?: string,
): Promise<Source> {
  if (!(await protectedBackup(file)))
    return { size: file.size, read: async (a, b) => file.slice(a, b) };
  if (!password || password.length > 256 || file.size < head + tag)
    throw Error(bad);
  const header = new Uint8Array(await file.slice(0, head).arrayBuffer());
  const size = new DataView(header.buffer).getFloat64(52);
  if (file.size !== envelopeSize(size)) throw Error(bad);
  const key = await derive(password, header);
  let cached: { index: number; block: Blob } | undefined;
  async function readBlock(i: number) {
    if (cached?.index === i) return cached.block;
    const start = head + i * (frame + tag);
    const encoded = await file.slice(start, start + frame + tag).arrayBuffer();
    try {
      const data = await crypto.subtle.decrypt(params(header, i), key, encoded);
      const block = new Blob([data]);
      new Uint8Array(data).fill(0);
      cached = { index: i, block };
      return block;
    } catch {
      throw Error(bad);
    }
  }
  return {
    size,
    async read(a, b) {
      if (
        !Number.isSafeInteger(a) ||
        !Number.isSafeInteger(b) ||
        a < 0 ||
        a > b ||
        b > size
      )
        throw Error(bad);
      const parts: Blob[] = [];
      for (let pos = a; pos < b;) {
        const index = Math.floor(pos / frame),
          offset = pos % frame,
          n = Math.min(frame - offset, b - pos);
        parts.push((await readBlock(index)).slice(offset, offset + n));
        pos += n;
      }
      return new Blob(parts);
    },
  };
}
