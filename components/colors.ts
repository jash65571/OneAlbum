// Numeric IDs are the seven original cloths saved in older libraries.
export type Finish = number | string | [string, string];
export const cloths = [
  ["Ultramarine", "#2847a2", "#fff5dd", 0],
  ["Poppy", "#ab3725", "#fff5d9", 3],
  ["Butter", "#eed88c", "#473821", 1],
  ["Pine", "#205748", "#fff1ce", 2],
  ["Lilac", "#b9b3d6", "#312745", 6],
  ["Natural", "#e1d6bf", "#433522", 4],
  ["Ink", "#323238", "#f2eee4", 8],
] as const;
export function parseHex(text: string) {
  const value = text.trim().replace(/^#/, "").toLowerCase();
  if (/^[0-9a-f]{6}$/.test(value)) return "#" + value;
  if (/^[0-9a-f]{3}$/.test(value))
    return "#" + Array.from(value, (c) => c + c).join("");
  return "";
}
export function stops(color: Finish = 0): [string, string?] {
  const fallback = cloths[0][1];
  if (typeof color === "number") return [cloths[color]?.[1] || fallback];
  if (Array.isArray(color))
    return [parseHex(color[0]) || fallback, parseHex(color[1]) || fallback];
  return [parseHex(color) || fallback];
}
export function rgb(hex: string) {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
}
export type HSV = { h: number; s: number; v: number };
export function toHSV(hex: string): HSV {
  const [r, g, b] = rgb(hex);
  const v = Math.max(r, g, b),
    d = v - Math.min(r, g, b);
  const hue = !d
    ? 0
    : v === r
      ? (g - b) / d
      : v === g
        ? 2 + (b - r) / d
        : 4 + (r - g) / d;
  return { h: (hue * 60 + 360) % 360, s: v ? d / v : 0, v };
}
export function fromHSV({ h, s, v }: HSV) {
  const channel = (n: number) => {
    const k = (n + h / 60) % 6;
    const x = v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
    return Math.round(x * 255)
      .toString(16)
      .padStart(2, "0");
  };
  return "#" + channel(5) + channel(3) + channel(1);
}
function linear(hex: string) {
  return rgb(hex).map((c) =>
    c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4,
  );
}
export function lettering(hex: string) {
  const [r, g, b] = linear(hex);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? "#000000" : "#ffffff";
}
export function partner(hex: string) {
  const { h, v } = toHSV(hex);
  return fromHSV({
    h: (h + 70) % 360,
    s: v > 0.72 ? 0.68 : 0.42,
    v: v > 0.72 ? 0.51 : 0.98,
  });
}
// Compare perceptual distances in OKLab, so variations in lightness count
// alongside hue and saturation when a library spans the color wheel.
function lab(hex: string) {
  const [r, g, b] = linear(hex);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}
let pool: { hex: string; point: number[] }[] | undefined;
export function nextColor(used: (Finish | undefined)[]): Finish {
  const taken = new Set<string>();
  for (const color of used) {
    const [a, b] = stops(color);
    taken.add(a);
    if (b) taken.add(b);
  }
  const index = cloths.findIndex(([, hex]) => !taken.has(hex));
  if (index !== -1) return index;
  const points = Array.from(taken, lab);
  pool ??= Array.from({ length: 720 }, (_, i) => {
    const hex = fromHSV({
      h: (i % 36) * 10,
      s: [0.19, 0.41, 0.65, 0.88][Math.floor(i / 36) % 4],
      v: [0.35, 0.51, 0.67, 0.82, 0.96][Math.floor(i / 144)],
    });
    return { hex, point: lab(hex) };
  });
  let winner = "",
    best = -1;
  for (const { hex, point } of pool) {
    if (taken.has(hex)) continue;
    let min = Infinity;
    for (const other of points) {
      const d =
        (point[0] - other[0]) ** 2 +
        (point[1] - other[1]) ** 2 +
        (point[2] - other[2]) ** 2;
      min = Math.min(min, d);
      if (min <= best) break;
    }
    if (min > best) {
      best = min;
      winner = hex;
    }
  }
  if (winner) return winner;
  // Keep finding unused shades after the curated palette is exhausted.
  for (let i = 0; i <= taken.size; i++) {
    const hex =
      "#" +
      ((0x587bcc + i * 0x9e3779) % 0x1000000).toString(16).padStart(6, "0");
    if (!taken.has(hex)) return hex;
  }
  return 0;
}
