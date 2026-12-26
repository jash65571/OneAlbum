"use client";
import { type ReactNode, type CSSProperties, useState, useEffect } from "react";
import { base } from "./data";
import { Album, Media } from "./model";

export const cloths = [
  ["Ultramarine", "#2847a2", "#fff5dd", 0],
  ["Poppy", "#ab3725", "#fff5d9", 3],
  ["Butter", "#eed88c", "#473821", 1],
  ["Pine", "#205748", "#fff1ce", 2],
  ["Lilac", "#b9b3d6", "#312745", 6],
  ["Natural", "#e1d6bf", "#433522", 4],
  ["Ink", "#323238", "#f2eee4", 8],
] as const;
export const prints = ["Alpenglow", "Open water", "Summer wind", "Last light"];
export function tint(n = 0) {
  const [, dye, foil] = cloths[n] || cloths[0];
  return { "--dye": dye, "--foil": foil } as CSSProperties;
}
export function useSource(blob?: Blob) {
  const [src, set] = useState("");
  useEffect(() => {
    if (!blob) {
      set("");
      return;
    }
    const local = URL.createObjectURL(blob);
    set(local);
    return () => URL.revokeObjectURL(local);
  }, [blob]);
  return blob ? src : "";
}
export function coverItem(a: Album, media: Media[]) {
  const list = media.filter((m) => m.album === a.id);
  return (
    list.find((m) => m.id === a.cover) ??
    (a.print === undefined ? list[0] : undefined)
  );
}
export function Swatches({
  value,
  update,
  title = "Cover color",
}: {
  value: number;
  update: (n: number) => void;
  title?: string;
}) {
  return (
    <div className="swatches" role="group" aria-label={title}>
      {cloths.map(([label], i) => (
        <button
          type="button"
          key={label}
          aria-label={label}
          style={tint(i)}
          aria-pressed={value === i}
          onClick={() => update(i)}
        >
          <span />
          <small aria-hidden>{label}</small>
        </button>
      ))}
    </div>
  );
}
export function Book({
  a,
  item,
  source,
  children,
  pick,
  date,
}: {
  a: Album;
  item?: Media;
  source?: string;
  children?: ReactNode;
  pick?: () => void;
  date?: () => void;
}) {
  const thumb = useSource(item?.thumb);
  const image =
    source ||
    item?.url ||
    thumb ||
    base + "/prints/" + (a.print ?? 0) + ".webp";
  const label = new Date(a.date + "T12:00:00").toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const picture = <img key={image} src={image} alt="" draggable={false} />;
  return (
    <div className="binding" style={tint(a.cloth)}>
      <div className="edges" />
      <div className="linen">
        <div className="pigment" key={a.cloth} />
        <div className="weave" />
        <div className="hinge" />
        <div className="front">
          {pick ? (
            <button
              type="button"
              className="insetPhoto"
              aria-label="Change cover photo"
              onClick={pick}
            >
              {picture}
              <span>Change photo</span>
            </button>
          ) : (
            <div className="insetPhoto">{picture}</div>
          )}
          <div className="emboss">
            {children || (
              <span className="bookTitle" style={{ fontSize: font(a.name) }}>
                {a.name}
              </span>
            )}
          </div>
          {date ? (
            <button type="button" className="bookDate" onClick={date}>
              {label}
            </button>
          ) : (
            <span className="bookDate">{label}</span>
          )}
        </div>
      </div>
    </div>
  );
}
export function font(name: string) {
  return name.length > 53
    ? "4.35cqw"
    : name.length > 35
      ? "5.25cqw"
      : name.length > 20
        ? "6.3cqw"
        : "8cqw";
}
export function Roll({ text }: { text: string }) {
  return (
    <span className="wordRoll">
      <span>{text}</span>
      <span aria-hidden="true" data-label={text} />
    </span>
  );
}
