import {
  Input,
  BlobSource,
  ALL_FORMATS,
  Output,
  BufferTarget,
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
// Bounded, on-device H.264 + AAC rendition. Leave long clips on ranged
// original playback. Never strip audio silently or replace the original.
export async function playbackCopy(
  file: File,
  seconds: number,
  signal?: AbortSignal,
) {
  if (!seconds || seconds > 65 || typeof VideoEncoder === "undefined") return;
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
    const target = new BufferTarget();
    const bitrate = Math.min(2000000, Math.floor(55000000 / seconds) - 128000);
    job = await Conversion.init({
      input,
      output: new Output({
        format: new Mp4OutputFormat({ fastStart: "in-memory" }),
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
    timer = setTimeout(stop, 45000);
    signal?.addEventListener("abort", stop, { once: true });
    await job.execute();
    if (
      target.buffer &&
      target.buffer.byteLength > 0 &&
      target.buffer.byteLength <= 8388608 &&
      (file.type !== "video/mp4" ||
        target.buffer.byteLength < file.size * 0.88 ||
        (await track.getCodec()) !== "avc")
    )
      return new Blob([target.buffer], { type: "video/mp4" });
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", stop);
    input.dispose();
  }
}
