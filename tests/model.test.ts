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
