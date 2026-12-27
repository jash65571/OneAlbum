export const fileTypes = new Map([
  ["jpg", "image/jpeg"],
  ["jpeg", "image/jpeg"],
  ["png", "image/png"],
  ["webp", "image/webp"],
  ["avif", "image/avif"],
  ["gif", "image/gif"],
  ["mp4", "video/mp4"],
  ["webm", "video/webm"],
  ["mov", "video/quicktime"],
  ["m4v", "video/mp4"],
  ["mkv", "video/x-matroska"],
  ["bmp", "image/bmp"],
  ["heic", "image/heic"],
  ["heif", "image/heif"],
  ["hif", "image/heif"],
  ["jfif", "image/jpeg"],
  ...[
    "dng",
    "arw",
    "cr2",
    "cr3",
    "nef",
    "nrw",
    "orf",
    "rw2",
    "raf",
    "pef",
    "srw",
  ].map((x) => [x, "image/x-raw"] as const),
]);

// Uploaded names are display metadata. Never let them select a handler for
// an executable, script, control file or drive when downloading originals.
const controls = /[<>:"/\\|?*\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g;
const reserved = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i;
const suffix = (name: string) =>
  name.match(/\.([a-zA-Z0-9]+)$/)?.[1]?.toLowerCase();
export function mediaNameAllowed(name: string, mime: string) {
  const ext = suffix(name);
  if (
    name.replace(controls, "") !== name ||
    name.startsWith(".") ||
    name.endsWith(".") ||
    name.trim() !== name
  )
    return false;
  if (!ext) return !name.includes(".");
  const actual = fileTypes.get(ext);
  return (
    actual === mime ||
    (!!actual &&
      ((actual.startsWith("image/hei") && mime.startsWith("image/hei")) ||
        (["video/mp4", "video/quicktime"].includes(actual) &&
          ["video/mp4", "video/quicktime"].includes(mime))))
  );
}
export function originalName(name: string, mime: string) {
  const clean = name.replace(controls, "_").replace(/^\.+/, "_").trim();
  const ext = suffix(clean);
  const accepted = ext && mediaNameAllowed(clean, mime);
  const ending = accepted
    ? clean.slice(-ext.length - 1)
    : "." + ([...fileTypes].find(([, v]) => v === mime)?.[0] ?? "bin");
  const base = accepted ? clean.slice(0, -ending.length) : clean;
  let prefix = "",
    bytes = 0;
  for (const char of base) {
    bytes += new TextEncoder().encode(char).length;
    if (bytes > 205 || prefix.length + char.length > 165) break;
    prefix += char;
  }
  const stem =
    (reserved.test(prefix) ? "_" : "") + prefix.replace(/[. ]+$/, "");
  return (stem || "AlbumDays") + ending;
}
