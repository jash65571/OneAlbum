import { type Media } from "./model";
// 64 horizontal comparisons plus mean RGB. Reject blank frames, which would
// otherwise match every fade-in, exposure or solid background.
export function fingerprint(rgba: Uint8ClampedArray) {
  let bits = 0n,
    r = 0,
    g = 0,
    b = 0,
    min = 255,
    max = 0;
  const lum = (n: number) => (rgba[n] * 3 + rgba[n + 1] * 6 + rgba[n + 2]) / 10;
  for (let y = 0; y < 8; y++)
    for (let x = 0; x < 9; x++) {
      const i = (y * 9 + x) * 4,
        l = lum(i);
      min = Math.min(min, l);
      max = Math.max(max, l);
      r += rgba[i];
      g += rgba[i + 1];
      b += rgba[i + 2];
      if (x < 8) bits = bits * 2n + BigInt(l > lum(i + 4));
    }
  if (max - min < 18) return;
  return (
    bits.toString(16).padStart(16, "0") +
    [r, g, b]
      .map((n) =>
        Math.round(n / 72)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  );
}
const pop = new Uint8Array(256);
for (let i = 1; i < 256; i++) pop[i] = pop[i >> 1] + (i & 1);
function close(a: Uint8Array, b: Uint8Array) {
  if (
    Math.abs(a[8] - b[8]) + Math.abs(a[9] - b[9]) + Math.abs(a[10] - b[10]) >
    60
  )
    return false;
  let distance = 0;
  for (let i = 0; i < 8; i++) {
    distance += pop[a[i] ^ b[i]];
    if (distance > 7) return false;
  }
  return true;
}
// Eight disjoint bands guarantee a shared bucket with <=7 differing bits.
// Compare only representatives and never merge, overwrite or delete files.
export function similar(items: Media[]) {
  const groups: Media[][] = [],
    exact = new Map<string, number>(),
    bands = new Map<number, number[]>(),
    codes: Uint8Array[] = [];
  for (const m of items) {
    const str = m.info?.fingerprint;
    const code = str
      ? Uint8Array.from(str.match(/../g)!, (v) => parseInt(v, 16))
      : new Uint8Array();
    let group = m.digest ? exact.get(m.digest) : undefined;
    const offset = m.type.startsWith("video/") ? 2048 : 0;
    if (code.length)
      for (let i = 0; i < 8 && group === undefined; i++) {
        group = bands
          .get(offset + i * 256 + code[i])
          ?.find(
            (g) =>
              close(code, codes[g]) &&
              Math.abs(
                (groups[g][0].info?.seconds || 0) - (m.info?.seconds || 0),
              ) < 2,
          );
      }
    if (group === undefined) {
      group = groups.length;
      groups.push([]);
      codes.push(code);
      if (code.length)
        for (let i = 0; i < 8; i++) {
          const k = offset + i * 256 + code[i];
          if (!bands.has(k)) bands.set(k, []);
          bands.get(k)!.push(group);
        }
    }
    if (m.digest) exact.set(m.digest, group);
    groups[group].push(m);
  }
  return groups.filter((group) => group.length > 1);
}
