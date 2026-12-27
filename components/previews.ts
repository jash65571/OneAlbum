import { base } from "./data";
import { type MediaInfo, readBytes } from "./model";
import { fingerprint } from "./similar";

type Source =
  | HTMLCanvasElement
  | OffscreenCanvas
  | HTMLImageElement
  | HTMLVideoElement
  | ImageBitmap;
type Frame = { el: Source; w: number; h: number; seconds?: number };
function bounds(w: number, h: number) {
  if (!(w > 0 && h > 0) || w * h > 120000000)
    throw Error("Preview dimensions unavailable.");
}
function surface(w: number, h: number) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw Error("Canvas unavailable.");
  return ctx;
}
async function raw(file: File): Promise<Frame> {
  if (file.size > 120000000) throw Error("Too large for a local RAW preview.");
  const src = base + "/codecs/libraw-1.6.0/index.js";
  const { default: LibRaw }: typeof import("libraw-wasm") = await import(
    /* webpackIgnore: true */ src
  );
  const decoder = new LibRaw();
  const timer = setTimeout(() => decoder.dispose(), 45000);
  try {
    await decoder.open(new Uint8Array(await readBytes(file)), {
      halfSize: true,
      useCameraWb: true,
      outputBps: 8,
    });
    const meta = await decoder.metadata();
    if (meta?.width && meta.height) bounds(meta.width, meta.height);
    const pixels = await decoder.imageData();
    if (!pixels || pixels.colors < 3 || pixels.bits !== 8)
      throw Error("No camera preview.");
    const { width: w, height: h, data, colors } = pixels;
    bounds(w, h);
    const ctx = surface(w, h),
      d = ctx.createImageData(w, h);
    for (let n = 0, j = 0; n < w * h; n++, j += colors) {
      d.data[n * 4] = data[j];
      d.data[n * 4 + 1] = data[j + 1];
      d.data[n * 4 + 2] = data[j + 2];
      d.data[n * 4 + 3] = 255;
    }
    ctx.putImageData(d, 0, 0);
    const rotated =
      meta?.width && meta.height && w > h !== meta.width > meta.height;
    return {
      el: ctx.canvas,
      w: (rotated ? meta?.height : meta?.width) || w,
      h: (rotated ? meta?.width : meta?.height) || h,
    };
  } finally {
    clearTimeout(timer);
    decoder.dispose();
  }
}
function timeout<T>(result: Promise<T>, ms = 30000) {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([
    result,
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(Error("Preview timed out.")), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}
async function heif(file: File): Promise<Frame> {
  const buffer = await readBytes(file);
  // One job per worker so a corrupt file or a timeout cannot poison the
  // queue or leave a large WASM heap alive after an import.
  const decoder = new Worker(base + "/codecs/heic-1.6.7/worker.js");
  try {
    const pixels = await timeout(
      new Promise<ImageData>((resolve, reject) => {
        const fail = () => reject(Error("Could not read this HEIF photo."));
        decoder.onerror = decoder.onmessageerror = fail;
        decoder.onmessage = ({ data }) => {
          if (data?.imageData instanceof ImageData) resolve(data.imageData);
          else fail();
        };
        decoder.postMessage({ id: 1, buffer }, [buffer]);
      }),
      45000,
    );
    bounds(pixels.width, pixels.height);
    if (typeof createImageBitmap === "function") {
      const el = await timeout(createImageBitmap(pixels));
      return { el, w: el.width, h: el.height };
    }
    const ctx = surface(pixels.width, pixels.height);
    ctx.putImageData(pixels, 0, 0);
    return { el: ctx.canvas, w: pixels.width, h: pixels.height };
  } finally {
    decoder.terminate();
  }
}
async function source(file: File, url: string): Promise<Frame> {
  if (file.type === "image/x-raw") return raw(file);
  if (file.type.startsWith("video/")) {
    const el = document.createElement("video");
    el.muted = true;
    el.playsInline = true;
    el.preload = "auto";
    try {
      await timeout(
        new Promise<void>((ok, no) => {
          el.onloadeddata = () => ok();
          el.onerror = () => no(Error("Unsupported video."));
          el.src = url;
        }),
      );
      bounds(el.videoWidth, el.videoHeight);
      const seconds = Number.isFinite(el.duration) ? el.duration : undefined;
      if (seconds && seconds > 0.3)
        await timeout(
          new Promise<void>((ok) => {
            el.onseeked = () => ok();
            el.currentTime = Math.min(1, seconds * 0.15);
          }),
          3000,
        ).catch(() => {});
      return { el, w: el.videoWidth, h: el.videoHeight, seconds };
    } catch {
      el.removeAttribute("src");
      el.load();
      const { videoFrame } = await import("./convert");
      return timeout(videoFrame(file));
    }
  }
  const img = new Image();
  img.src = url;
  try {
    await timeout(img.decode());
    return { el: img, w: img.naturalWidth, h: img.naturalHeight };
  } catch {
    if (
      (file.type === "image/heic" || file.type === "image/heif") &&
      file.size <= 80000000
    ) {
      return heif(file);
    }
    throw Error("Image could not be decoded.");
  }
}
async function tags(file: File): Promise<MediaInfo> {
  if (!file.type.startsWith("image/")) return {};
  try {
    const { parse } = await import("exifr");
    const data = await parse(file.slice(0, 1024 * 1024), {
      pick: ["DateTimeOriginal", "Model", "Make"],
      gps: false,
      reviveValues: false,
    });
    if (!data) return {};
    const date = String(data.DateTimeOriginal).match(/^(\d{4}):(\d\d):(\d\d)/);
    const captured = date?.slice(1).join("-");
    const camera = [data.Make, data.Model]
      .filter((s) => typeof s === "string")
      .join(" ")
      .replace(/[\u0000-\u001f\u007f]/g, "")
      .trim()
      .slice(0, 90);
    return {
      camera: camera || undefined,
      captured:
        captured &&
        Number.isFinite(Date.parse(captured)) &&
        new Date(captured).toISOString().startsWith(captured)
          ? captured
          : undefined,
    };
  } catch {
    return {};
  }
}
export async function previews(file: File) {
  const url = URL.createObjectURL(file);
  let frame: Frame | undefined;
  const info = await tags(file);
  try {
    frame = await source(file, url);
    const { el, w, h, seconds } = frame;
    bounds(w, h);
    async function render(size: number, max: number): Promise<Blob> {
      const ratio = Math.min(1, size / Math.max(w, h)),
        ctx = surface(
          Math.max(1, Math.round(w * ratio)),
          Math.max(1, Math.round(h * ratio)),
        );
      const canvas = ctx.canvas;
      try {
        ctx.imageSmoothingQuality = "high";
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(el, 0, 0, canvas.width, canvas.height);
        if (size === 640) {
          const tiny = surface(9, 8);
          tiny.imageSmoothingQuality = "high";
          tiny.drawImage(canvas, 0, 0, 9, 8);
          info.fingerprint = fingerprint(tiny.getImageData(0, 0, 9, 8).data);
        }
        const b = await timeout(
          new Promise<Blob>((ok, no) =>
            canvas.toBlob(
              (blob) => (blob ? ok(blob) : no(Error("Encoding failed."))),
              "image/jpeg",
              size === 640 ? 0.85 : 0.92,
            ),
          ),
        );
        if (b.size > max && size > 128) return render(size * 0.75, max);
        return b;
      } finally {
        canvas.width = canvas.height = 1;
      }
    }
    info.width = w;
    info.height = h;
    if (seconds && seconds > 0 && seconds <= 604800)
      info.seconds = Math.round(seconds * 1000) / 1000;
    const thumb = await render(640, 500000),
      preview = await render(1920, 2000000);
    return {
      info,
      failed: false,
      length: thumb.size,
      bytes: new Blob([thumb, preview]),
    };
  } catch {
    // Explicit original-only status. The protocol uses a one-byte finish flag,
    // never writes it to storage and doesn't advertise a preview URL.
    return {
      info,
      failed: true,
      length: 0,
      bytes: new Blob([new Uint8Array(1)]),
    };
  } finally {
    URL.revokeObjectURL(url);
    if (frame?.el instanceof HTMLVideoElement) {
      frame.el.removeAttribute("src");
      frame.el.load();
    }
    if (frame?.el instanceof ImageBitmap) frame.el.close();
  }
}
