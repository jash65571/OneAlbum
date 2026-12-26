import { test, expect } from "vitest";
import {
  examples,
  select,
  safe,
  validate,
  same,
  limit,
} from "../components/model";
import { invite } from "../components/data";
test("sample media never repeats a photo", () => {
  expect(new Set(examples.map((m) => m.url)).size).toBe(13);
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
test("archive names never contain path separators", () =>
  expect(safe("../x/y")).not.toContain("/"));
test("guest query value is encoded", () =>
  expect(invite("a&b", "view")).toBe("/guest/?album=a%26b&mode=view"));
