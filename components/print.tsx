"use client";
import { type ReactNode, type CSSProperties, useState, useEffect } from "react";
import { base, kit } from "./data";
import { Album, Media } from "./model";

import { cloths, lettering, stops, type Finish } from "./colors";
export const prints = ["Alpenglow", "Open water", "Summer wind", "Last light"];
export function tint(n: Finish = 0) {
  const [top, bottom] = stops(n);
  const dye = bottom || top;
  const foil =
    typeof n === "number" && cloths[n] ? cloths[n][2] : lettering(dye);
  return {
    "--dye": dye,
    "--foil": foil,
    "--cloth-fill": bottom
      ? "linear-gradient(170deg," + top + "," + bottom + " 65%)"
      : top,
    "--chip": bottom
      ? "linear-gradient(145deg," + top + "," + bottom + ")"
      : top,
  } as CSSProperties;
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
    item?.poster ||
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
        <div
          className="pigment"
          key={typeof a.cloth === "number" ? a.cloth : "custom"}
        />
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
          ) : a.date ? (
            <span className="bookDate">{label}</span>
          ) : (
            <span
              className="bookDate bookImprint"
              role="img"
              aria-label="AlbumDays"
              style={{
                maskImage:
                  "url(" + kit + "/svg/albumdays-wordmark-currentColor.svg)",
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
}
export function Lockup({
  primary = false,
  paper = false,
}: {
  primary?: boolean;
  paper?: boolean;
}) {
  return (
    <div className={primary ? "lockup primary" : "lockup"}>
      <span
        className="brandSymbol"
        aria-hidden
        style={{
          maskImage: "url(" + kit + "/svg/albumdays-mark-currentColor.svg)",
        }}
      />
      {(paper ? ["light"] : ["light", "dark"]).map((tone) => (
        <img
          key={tone}
          data-tone={tone}
          loading={primary ? "lazy" : "eager"}
          src={kit + "/svg/albumdays-wordmark-" + tone + "-theme.svg"}
          width={460}
          height={104}
          alt="AlbumDays"
          draggable={false}
        />
      ))}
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
