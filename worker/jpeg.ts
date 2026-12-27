// Accept browser-produced JPEG derivatives. Keep entropy-coded pixels and tables
// byte-for-byte, remove comments, embedded thumbnails and application metadata.
// This does not change the stored original or constitute an antivirus check.
import { check } from "./common";
export function publicJpeg(input: ArrayBuffer, edge: 640 | 1920): ArrayBuffer {
  const b = new Uint8Array(input),
    end = b.length,
    bad = "Invalid preview. Regenerate the preview and try again.";
  const valid: (ok: unknown) => asserts ok = (ok) => check(ok, bad, 415);
  valid(
    end >= 16 &&
      end <= (edge === 640 ? 500000 : 2000000) &&
      b[0] === 255 &&
      b[1] === 216,
  );
  const word = (n: number) => b[n] * 256 + b[n + 1];
  let pos = 2,
    last = 0,
    segments = 0,
    scans = 0,
    frame = false,
    q = false,
    h = false;
  const slices: Uint8Array[] = [];
  while (pos < end) {
    const mark = pos;
    valid(++segments <= 512 && b[pos++] === 255);
    while (pos < end && b[pos] === 255) pos++;
    const k = b[pos++];
    if (k === 217) {
      valid(pos === end && scans > 0);
      if (!last) return input;
      slices.push(b.subarray(last));
      const clean = new Uint8Array(slices.reduce((n, x) => n + x.length, 0));
      let at = 0;
      for (const part of slices) {
        clean.set(part, at);
        at += part.length;
      }
      return clean.buffer;
    }
    const len = word(pos),
      next = pos + len;
    valid(len >= 2 && next <= end);
    if (k === 254 || (k >= 224 && k <= 239)) {
      slices.push(b.subarray(last, mark));
      last = next;
    } else if (k === 192 || k === 193 || k === 194) {
      valid(!frame && len >= 11 && b[pos + 2] === 8);
      const height = word(pos + 3),
        width = word(pos + 5),
        channels = b[pos + 7];
      valid(
        width > 0 &&
          width <= edge &&
          height > 0 &&
          height <= edge &&
          (channels === 1 || channels === 3) &&
          len === 8 + 3 * channels,
      );
      frame = true;
    } else if (k === 219) {
      valid(len >= 67);
      q = true;
    } else if (k === 196) {
      valid(len >= 20);
      h = true;
    } else if (k === 221) valid(len === 4);
    else if (k === 218) {
      const channels = b[pos + 2];
      valid(
        ++scans <= 64 &&
          frame &&
          q &&
          h &&
          channels >= 1 &&
          channels <= 3 &&
          len === 6 + 2 * channels,
      );
      let n = next;
      for (;;) {
        const run = b.indexOf(255, n);
        valid(run >= 0 && run + 1 < end);
        let at = run + 1;
        while (at < end && b[at] === 255) at++;
        if (b[at] === 0 || (b[at] >= 208 && b[at] <= 215)) {
          n = at + 1;
          continue;
        }
        valid(run > next);
        pos = run;
        break;
      }
      continue;
    } else valid(false);
    pos = next;
  }
  check(false, bad, 415);
}
