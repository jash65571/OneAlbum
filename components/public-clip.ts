"use client";
import { useEffect, useRef } from "react";
import { base, photos } from "./data";

// Some engines require seekable responses. Retry only the small films we
// publish ourselves, never a signed URL, visitor video or customer original.
export function usePublicClip() {
  const recovery = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      recovery.current?.abort();
      recovery.current = null;
    },
    [],
  );
  return function recover(
    path: string,
    ready: (url: string) => void,
    fail: () => void,
  ) {
    const sample =
      path === photos + "fireworks.mp4" || path === photos + "confetti.mp4";
    const lesson =
      path.startsWith(base + "/field/notes/") &&
      /^\d{2}\.mp4$/.test(path.slice((base + "/field/notes/").length));
    if (!sample && !lesson) return fail();
    // A native media process can support MP4 over HTTP but reject blob URLs.
    // Retry the original route once with a fresh cache key, then stop.
    if (recovery.current) {
      if (recovery.current.signal.aborted) return fail();
      recovery.current.abort();
      ready(path + "?retry=1");
      return;
    }
    const cap = sample ? 2 * 1024 * 1024 : 768 * 1024;
    const controller = new AbortController();
    recovery.current = controller;
    const timer = setTimeout(() => controller.abort(), 20000);
    void (async () => {
      try {
        const file = await fetch(path + "?buffer=1", {
          mode: "same-origin",
          redirect: "error",
          credentials: "omit",
          signal: controller.signal,
        });
        if (
          file.status !== 200 ||
          !file.body ||
          file.headers
            .get("content-type")
            ?.split(";")[0]
            .trim()
            .toLowerCase() !== "video/mp4" ||
          Number(file.headers.get("content-length")) > cap
        )
          throw Error();
        const reader = file.body.getReader();
        const bytes = new Uint8Array(cap);
        let length = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (length + value.byteLength > cap) throw Error();
          bytes.set(value, length);
          length += value.byteLength;
        }
        if (!length || controller.signal.aborted) throw Error();
        const local = URL.createObjectURL(
          new Blob([bytes.subarray(0, length)], { type: "video/mp4" }),
        );
        controller.signal.addEventListener(
          "abort",
          () => URL.revokeObjectURL(local),
          { once: true },
        );
        ready(local);
      } catch {
        controller.abort();
        if (recovery.current === controller) fail();
      } finally {
        clearTimeout(timer);
      }
    })();
  };
}
