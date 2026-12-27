"use client";
import { useState, useRef } from "react";
import { usePublicClip } from "./public-clip";
import { base } from "./data";
import { signal } from "./signal";
export function LessonPlayer({ n, name }: { n: string; name: string }) {
  const played = useRef(false),
    ended = useRef(false);
  const recover = usePublicClip();
  const [failed, setFailed] = useState(false);
  const [local, setLocal] = useState("");
  const path = base + "/field/notes/" + n + ".mp4";
  if (failed)
    return (
      <a className="underline" href={path} download>
        Download the short film (MP4)
      </a>
    );
  return (
    <video
      onError={(e) => {
        if (e.target === e.currentTarget)
          recover(path, setLocal, () => setFailed(true));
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
      src={local || path}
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
