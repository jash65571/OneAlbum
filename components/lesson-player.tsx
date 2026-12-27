"use client";
import { useState, useEffect, useRef } from "react";
import { base } from "./data";
import { signal } from "./signal";
export function LessonPlayer({ n, name }: { n: string; name: string }) {
  const played = useRef(false),
    ended = useRef(false);
  const local = useRef(""),
    attempted = useRef(false);
  const [failed, setFailed] = useState(false);
  const path = base + "/field/notes/" + n + ".mp4";
  useEffect(
    () => () => {
      if (local.current) URL.revokeObjectURL(local.current);
    },
    [],
  );
  async function fallback(el: HTMLVideoElement) {
    if (attempted.current) {
      setFailed(true);
      return;
    }
    attempted.current = true;
    // Some media engines require range support. Only these short public films
    // can fall back to a local, seekable video. Never fetch a visitor URL.
    try {
      const file = await fetch(path, {
        redirect: "error",
        credentials: "omit",
        signal: AbortSignal.timeout(15000),
      });
      const cap = 768 * 1024;
      if (
        !file.ok ||
        !file.headers.get("content-type")?.startsWith("video/mp4") ||
        Number(file.headers.get("content-length")) > cap
      )
        throw Error();
      const reader = file.body!.getReader();
      const bytes = new Uint8Array(cap);
      let length = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!el.isConnected || length + value.length > cap) {
          await reader.cancel();
          throw Error();
        }
        bytes.set(value, length);
        length += value.length;
      }
      if (!el.isConnected) return;
      local.current = URL.createObjectURL(
        new Blob([bytes.subarray(0, length)], { type: "video/mp4" }),
      );
      el.src = local.current;
      el.load();
    } catch {
      if (el.isConnected) setFailed(true);
    }
  }
  if (failed)
    return (
      <a className="underline" href={path} download>
        Download the short film (MP4)
      </a>
    );
  return (
    <video
      onError={(e) => {
        if (e.target === e.currentTarget) void fallback(e.currentTarget);
      }}
      preload="none"
      playsInline
      controls
      aria-label={name}
      onPlaying={() => {
        if (!played.current) {
          signal("play");
          played.current = true;
        }
      }}
      onEnded={() => {
        if (!ended.current) {
          signal("finish");
          ended.current = true;
        }
      }}
      poster={base + "/field/sizes/" + n + ".webp"}
      src={path}
    >
      <track
        kind="captions"
        label="English"
        srcLang="en"
        src={base + "/field/notes/" + n + ".vtt"}
      />
    </video>
  );
}
