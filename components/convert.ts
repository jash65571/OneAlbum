import {
  Input,
  BlobSource,
  ALL_FORMATS,
  Output,
  AppendOnlyStreamTarget,
  Mp4OutputFormat,
  Conversion,
  canEncodeAudio,
  CanvasSink,
} from "mediabunny";
let aac: Promise<void> | undefined;
const source = (file: File) =>
  new Input({ formats: ALL_FORMATS, source: new BlobSource(file) });
export async function videoFrame(file: File) {
  const input = source(file);
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) throw Error("No video track.");
    const frame = await new CanvasSink(track, {
      width: Math.min(1920, await track.getDisplayWidth()),
    }).getCanvas(0);
    if (!frame) throw Error("No video frame.");
    return {
      el: frame.canvas,
      w: await track.getDisplayWidth(),
      h: await track.getDisplayHeight(),
      seconds: await input.computeDuration(),
    };
  } finally {
    input.dispose();
  }
}
// Bounded, on-device H.264 + AAC rendition. Leave unsupported clips on ranged
// original playback. Never strip audio silently or replace the original.
export async function playbackCopy(
  file: File,
  seconds: number,
  signal?: AbortSignal,
  progress?: (percent: number) => void,
) {
  if (!seconds || seconds > 600 || typeof VideoEncoder === "undefined") return;
  const { connection, deviceMemory } = navigator as Navigator & {
    connection?: { saveData?: boolean; effectiveType?: string };
    deviceMemory?: number;
  };
  if (
    seconds > 65 &&
    (connection?.saveData ||
      /2g/.test(connection?.effectiveType || "") ||
      (deviceMemory ?? 8) < 4)
  )
    return;
  const input = source(file);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let job: Conversion | undefined;
  const stop = () => {
    void job?.cancel().catch(() => {});
  };
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track || !(await track.canDecode())) return;
    const audio = await input.getPrimaryAudioTrack();
    if (audio && !(await canEncodeAudio("aac"))) {
      aac ??= import("@mediabunny/aac-encoder").then((m) =>
        m.registerAacEncoder(),
      );
      await aac;
    }
    const w = await track.getDisplayWidth(),
      h = await track.getDisplayHeight();
    const scale = Math.min(1, 1280 / Math.max(w, h), 720 / Math.min(w, h));
    const even = (n: number) => Math.max(2, 2 * Math.round((n * scale) / 2));
    // Put the index first for cheap ranged seeks. Emit sequential blobs
    // rather than building a second contiguous copy of the encoded file.
    const limit = seconds <= 65 ? 8388608 : Math.min(67108864, file.size);
    const parts: Blob[] = [];
    let total = 0;
    const target = new AppendOnlyStreamTarget(
      new WritableStream<Uint8Array>({
        write(bytes) {
          total += bytes.byteLength;
          if (total > limit) throw Error("Video exceeds playback budget.");
          parts.push(new Blob([new Uint8Array(bytes)]));
        },
      }),
    );
    const bitrate = Math.min(
      2000000,
      Math.floor((6.6 * limit) / seconds) - 128000,
    );
    if (bitrate < 450000) return;
    job = await Conversion.init({
      input,
      output: new Output({
        format: new Mp4OutputFormat({
          fastStart: "in-memory",
        }),
        target,
      }),
      tracks: "primary",
      tags: {},
      showWarnings: false,
      video: {
        width: even(w),
        height: even(h),
        fit: "contain",
        bitrate,
        codec: "avc",
        keyFrameInterval: 2,
        forceTranscode: true,
        allowTransformationMetadata: false,
      },
      audio: { codec: "aac", bitrate: 128000, numberOfChannels: 2 },
    });
    if (!job.isValid || job.discardedTracks.length || signal?.aborted) return;
    let percent = -1;
    job.onProgress = (value) => {
      const rounded = Math.min(100, Math.round(value * 100));
      if (rounded > percent) {
        percent = rounded;
        progress?.(rounded);
      }
    };
    timer = setTimeout(stop, Math.min(180000, Math.max(45000, seconds * 700)));
    signal?.addEventListener("abort", stop, { once: true });
    await job.execute();
    if (
      total > 0 &&
      total <= limit &&
      (file.type !== "video/mp4" ||
        total < file.size * 0.88 ||
        (await track.getCodec()) !== "avc")
    )
      return new Blob(parts, { type: "video/mp4" });
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", stop);
    input.dispose();
  }
}
