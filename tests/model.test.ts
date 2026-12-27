import { test, expect, vi } from "vitest";
import {
  examples,
  select,
  safe,
  validate,
  typedFile,
  readBytes,
  copyPhoto,
  same,
  limit,
} from "../components/model";
import { invite } from "../components/data";
test("sample media never repeats a photo", () => {
  expect(new Set(examples.map((m) => m.url)).size).toBe(examples.length);
  expect(new Set(examples.map((m) => m.id)).size).toBe(examples.length);
  expect(select(examples, "Video", "").filter((m) => m.poster)).toHaveLength(2);
});
test("filters by author or description", () => {
  expect(select(examples, "Photo", "Dock")).toHaveLength(1);
  expect(select(examples, "Video", "Alex")).toHaveLength(0);
  expect(select(examples, "All", "maya")).toHaveLength(6);
});
test("exact duplicate, including across chunk boundaries", async () => {
  const b = new Uint8Array(1048576);
  expect(await same(new Blob([b, "a"]), new Blob([b, "b"]))).toBe(false);
  expect(await same(new Blob([b, "a"]), new Blob([b, "a"]))).toBe(true);
});
test("reject unsupported, empty or over-limit media", () => {
  expect(() =>
    validate(new File(["x"], "x", { type: "text/plain" }), 0),
  ).toThrow();
  expect(() => validate(new File([], "x", { type: "image/png" }), 0)).toThrow();
  expect(() =>
    validate(new File(["x"], "x", { type: "video/mp4" }), limit),
  ).toThrow();
});
test("a transient picker failure keeps the exact original, but missing bytes and denied reads fail", async () => {
  const photo = new File(["sample"], "view.webp", {
    type: "image/webp",
    lastModified: 1200,
  });
  const read = vi.spyOn(photo, "arrayBuffer");
  read.mockRejectedValueOnce(new DOMException("", "NotFoundError"));
  const recovered = await copyPhoto(photo);
  expect(await recovered.text()).toBe("sample");
  expect(recovered.lastModified).toBe(photo.lastModified);
  expect(recovered.type).toBe(photo.type);
  expect(recovered.name).toBe(photo.name);
  read.mockResolvedValueOnce(new ArrayBuffer(1));
  await expect(readBytes(photo)).rejects.toThrow("Incomplete file");
  read.mockRejectedValueOnce(
    new DOMException("Access denied", "NotAllowedError"),
  );
  await expect(readBytes(photo)).rejects.toThrow("Access denied");
  expect(read).toHaveBeenCalledTimes(4);
});
test("archive names never contain path separators", () =>
  expect(safe("../x/y")).not.toContain("/"));
test("guest query value is encoded", () =>
  expect(invite("a&b", "view")).toBe("/guest/?album=a%26b&mode=view"));

test("typeless browser uploads retain the exact original and explicit types stay authoritative", async () => {
  const a = new File(["camera"], "image.WeBP", { lastModified: 123 });
  const f = typedFile(a);
  expect(f.type).toBe("image/webp");
  expect(f.lastModified).toBe(a.lastModified);
  expect(await same(a, f)).toBe(true);
  expect(() =>
    validate(typedFile(new File(["x"], "fake.jpg", { type: "text/plain" })), 0),
  ).toThrow();
  expect(() => validate(typedFile(new File(["x"], "bad.svg")), 0)).toThrow();
});

import {
  nextColor,
  stops,
  lettering,
  parseHex,
  toHSV,
  fromHSV,
  cloths,
  type Finish,
} from "../components/colors";
test("100 albums get distinct default cloths even with legacy and custom covers", () => {
  const used: (Finish | undefined)[] = [
    undefined,
    1,
    "#DA16FE",
    ["#5590ee", "#c702da"],
  ];
  const seen = new Set(used.flatMap((value) => stops(value)));
  for (let i = 0; i < 100; i++) {
    const color = nextColor(used);
    const [hex] = stops(color);
    expect(hex).toMatch(/^#[a-f0-9]{6}$/);
    expect(seen.has(hex)).toBe(false);
    seen.add(hex);
    used.push(color);
  }
});
test("hex, HSV and old cloth ids round trip without drifting", () => {
  expect(parseHex("f3B")).toBe("#ff33bb");
  expect(parseHex(" #001Fa0 ")).toBe("#001fa0");
  expect(parseHex("broken")).toBe("");
  expect(lettering("#f6e4c3")).toBe("#000000");
  expect(lettering("#101125")).toBe("#ffffff");
  cloths.forEach(([, dye], i) => expect(stops(i)[0]).toBe(dye));
  for (const hex of [
    "#000000",
    "#888888",
    "#ffffff",
    "#00ff00",
    "#ff0000",
    "#0000ff",
    "#f09d3a",
    "#083ff0",
    ...cloths.map((x) => x[1]),
  ]) {
    expect(fromHSV(toHSV(hex))).toBe(hex);
  }
});
import { fingerprint, similar } from "../components/similar";
test("a camera extension with missing MIME keeps original bytes and timestamp", async () => {
  for (const suffix of [
    "DNG",
    "HEIC",
    "HEIF",
    "ARW",
    "NEF",
    "CR3",
    "RAF",
    "MKV",
    "M4V",
    "BMP",
  ]) {
    const source = new File(["sample"], "capture." + suffix, {
      lastModified: 277,
    });
    const file = typedFile(source);
    validate(file, 0);
    expect(await same(file, source)).toBe(true);
    expect(file.lastModified).toBe(277);
  }
});
test("similar shots include small edits, reject color changes and blank frames, and preserve exact file groups", () => {
  const gray = new Uint8ClampedArray(9 * 8 * 4).fill(90);
  expect(fingerprint(gray)).toBeUndefined();
  for (let i = 0; i < 72; i++) gray[4 * i + 1] = (i % 9) * 30;
  expect(fingerprint(gray)).toHaveLength(22);
  const sample = examples[0];
  const frames = [
    "0123456789abcdef507090",
    "0123456789abcde0507090",
    "0123456789abcdefffffffff".slice(0, 22),
    "0123456789abcde0ffffff",
  ].map((v, i) => ({ ...sample, id: String(i), info: { fingerprint: v } }));
  const list = similar([
    ...frames,
    { ...sample, id: "u", digest: "one" },
    { ...sample, id: "v", digest: "one" },
  ]);
  expect(list.map((g) => g.map((m) => m.id))).toEqual([
    ["0", "1"],
    ["2", "3"],
    ["u", "v"],
  ]);
});
test("search includes host notes, dates and camera model", () => {
  const items = [
    {
      ...examples[0],
      info: { camera: "Test 55", captured: "2024-08-15" },
      note: "Very high tide",
    },
  ];
  for (const term of ["test 55", "high tide", "2024-08", "image/webp"])
    expect(select(items, "Photo", term)).toHaveLength(1);
});

import { chunk, hash } from "../components/cloud";
import { streamOriginal } from "../components/store";

test("a stream cut inside a checksum block resumes from its exact byte offset", async () => {
  const bytes = new Uint8Array(chunk + 17).fill(19);
  bytes[chunk - 1] = 111;
  bytes[chunk] = 211;
  const offset = chunk - 7;
  const parts =
    (await hash(bytes.slice(0, chunk).buffer)) +
    (await hash(bytes.slice(chunk).buffer));
  const digest = await hash(new TextEncoder().encode(parts).buffer);
  const media = {
    ...examples[0],
    size: bytes.length,
    remote: "/api/me/files/test",
    digest,
  };
  const calls = vi
    .fn()
    .mockResolvedValueOnce(
      new Response(bytes.slice(0, offset), {
        headers: { "Content-Length": String(bytes.length) },
      }),
    )
    .mockResolvedValueOnce(
      new Response(bytes.slice(offset), {
        status: 206,
        headers: {
          "Content-Length": String(bytes.length - offset),
          "Content-Range":
            "bytes " + offset + "-" + (bytes.length - 1) + "/" + bytes.length,
        },
      }),
    );
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("navigator", { onLine: true });
  vi.stubGlobal("fetch", calls);
  try {
    const output = new Uint8Array(bytes.length);
    let count = 0;
    await streamOriginal(media, async (b) => {
      output.set(b, count);
      count += b.length;
    });
    expect(count).toBe(bytes.length);
    expect(await hash(output.buffer)).toBe(await hash(bytes.buffer));
    expect(calls).toHaveBeenCalledTimes(2);
    expect(calls.mock.calls[1][1].headers.Range).toBe("bytes=" + offset + "-");
  } finally {
    vi.unstubAllGlobals();
  }
});

test("a same-length corrupted guest download fails verification before delivery", async () => {
  const part = await hash(new TextEncoder().encode("one").buffer);
  const digest = await hash(new TextEncoder().encode(part).buffer);
  const media = {
    ...examples[0],
    size: 3,
    remote: "/api/g/test/view/files/test",
  };
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      new Response("two", {
        headers: { "Content-Length": "3", "X-AlbumDays-Digest": digest },
      }),
    ),
  );
  try {
    await expect(streamOriginal(media, async () => {})).rejects.toThrow(
      "Original verification failed.",
    );
  } finally {
    vi.unstubAllGlobals();
  }
});

import { mediaNameAllowed, originalName } from "../components/media-name";
test("downloaded originals keep a safe media extension, even for legacy names and long Unicode", () => {
  for (const bad of [
    "file.url",
    "run.js",
    "file.ps1 ",
    ".config",
    "file.cmd",
    "a.scr",
    "guest.svg",
    "file.jpg:stream",
    "x.exe.",
    "../image.jpg",
  ]) {
    expect(mediaNameAllowed(bad, "image/jpeg")).toBe(false);
    expect(originalName(bad, "image/jpeg")).toMatch(/\.jpg$/);
  }
  expect(originalName("photo.HEIC", "image/heif")).toBe("photo.HEIC");
  expect(originalName("CON.jpg", "image/jpeg")).toBe("_CON.jpg");
  expect(originalName("photo.jpeg", "image/jpeg")).toBe("photo.jpeg");
  const name = originalName("🌻".repeat(120) + ".JPG", "image/jpeg");
  expect(new TextEncoder().encode(name).length).toBeLessThan(225);
  expect(name.endsWith(".JPG")).toBe(true);
});
