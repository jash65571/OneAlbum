"use client";
import { useId, type Ref } from "react";
import { QRCodeSVG } from "qrcode.react";
import { rgb, stops, type Finish } from "./colors";

function bloom() {
  const points = (r: number, i: number) => {
    const a = ((i - 0.5) * Math.PI) / 6;
    return [240 + Math.cos(a) * r, 240 + Math.sin(a) * r];
  };
  let path = "M" + points(188, 0).join(" ");
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6,
      x = 240 + Math.cos(a) * 232,
      y = 240 + Math.sin(a) * 232;
    const u = Math.sin(a) * 47,
      v = Math.cos(a) * 47;
    path +=
      " C" + [x + u, y - v, x - u, y + v, ...points(188, i + 1)].join(" ");
  }
  return path + "Z";
}
// Artwork uses its own space. The QR matrix and its four-module quiet zone
// are placed last and are never masked, recolored by the pattern, or clipped.
export const shapes = [
  { name: "Classic", y: 12, size: 456, path: "" },
  {
    name: "Heart",
    y: 87,
    size: 257,
    path: "M240 462 C190 433 13 320 13 163 C13 25 139 -19 240 74 C341 -19 467 25 467 163 C467 320 290 433 240 462Z",
  },
  {
    name: "Travel",
    y: 116,
    size: 286,
    path: "M156 94 V61 Q156 21 196 21 H284 Q324 21 324 61 V94 H293 V65 Q293 52 280 52 H200 Q187 52 187 65 V94Z M93 94 H387 Q441 94 441 148 V370 Q441 424 387 424 H93 Q39 424 39 370 V148 Q39 94 93 94Z M96 413 H134 V445 Q134 465 115 465 Q96 465 96 445Z M346 413 H384 V445 Q384 465 365 465 Q346 465 346 445Z",
  },
  {
    name: "Camera",
    y: 103,
    size: 296,
    path: "M72 88 H136 L158 54 Q165 43 181 43 H299 Q315 43 322 54 L344 88 H408 Q465 88 465 145 V362 Q465 419 408 419 H72 Q15 419 15 362 V145 Q15 88 72 88Z M57 94 V73 Q57 64 66 64 H104 Q113 64 113 73 V94Z",
  },
  { name: "Bloom", y: 110, size: 260, path: bloom() },
  {
    name: "Birthday",
    y: 148,
    size: 272,
    path:
      "M84 132 H396 Q435 132 435 171 V428 H45 V171 Q45 132 84 132Z M32 414 H448 A17 17 0 0 1 448 448 H32 A17 17 0 0 1 32 414Z " +
      [130, 240, 350]
        .map(
          (x) =>
            "M" +
            (x - 14) +
            " 136 v-52 h28 v52Z M" +
            x +
            " 74 C" +
            (x - 40) +
            " 72 " +
            (x - 8) +
            " 35 " +
            x +
            " 17 C" +
            (x + 31) +
            " 52 " +
            (x + 27) +
            " 72 " +
            x +
            " 74Z",
        )
        .join(" "),
  },
  {
    name: "Cat",
    y: 115,
    size: 281,
    path: "M49 198 Q26 39 58 29 Q80 16 170 94 Q240 76 310 94 Q400 16 422 29 Q454 39 431 198 Q451 232 451 283 C451 387 356 443 240 443 C124 443 29 387 29 283 Q29 232 49 198Z",
  },
  {
    name: "Ticket",
    y: 54,
    size: 292,
    path: "M82 22 H398 Q418 22 418 42 V342 A30 30 0 0 0 418 402 V438 Q418 458 398 458 H82 Q62 458 62 438 V402 A30 30 0 0 0 62 342 V42 Q62 22 82 22Z",
  },
] as const;
export type Shape = (typeof shapes)[number]["name"];
export function preferredShape(id: string, occasion: string): Shape {
  const auto: Record<string, Shape> = {
    Wedding: "Heart",
    Family: "Bloom",
    Birthday: "Birthday",
    Trip: "Travel",
    Concert: "Ticket",
    Friends: "Camera",
    Graduation: "Camera",
  };
  try {
    const saved = localStorage.getItem("oa-qr-" + id);
    const preset = shapes.find((s) => s.name === saved);
    if (preset) return preset.name;
  } catch {}
  return auto[occasion] || "Classic";
}
function darken(hex: string, limit: number) {
  const c = rgb(hex),
    scale = Math.min(
      1,
      limit / (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]),
    );
  return (
    "#" +
    c
      .map((n) =>
        Math.round(n * 255 * scale)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  );
}
function Motif({ shape, ink }: { shape: Shape; ink: string }) {
  switch (shape) {
    case "Travel":
      return (
        <>
          <path d="M74 95V423 M406 95V423" stroke="#fff" strokeWidth="13" />
          <g transform="translate(425 159) rotate(22) scale(.89)">
            <rect
              x="-37"
              y="-31"
              width="74"
              height="62"
              rx="9"
              stroke="#fff"
              strokeWidth="7"
              fill={ink}
            />
            <path
              fill="#fff"
              d="M-4 -8V-18 Q0 -28 4 -18V-8L23 5V10L4 4V15L11 20V23L0 21L-11 23V20L-4 15V4L-23 10V5Z"
            />
          </g>
        </>
      );
    case "Camera":
      return (
        <>
          <circle cx="421" cy="144" r="20" fill="#fff" />
          <circle cx="421" cy="144" r="10" fill={ink} />
          <path d="M31 194H84 M396 194H450" stroke="white" strokeWidth="10" />
        </>
      );
    case "Birthday":
      return (
        <path
          d="M41 196 Q61 245 82 204 T111 204 M369 204 Q390 245 411 204 T440 204 M40 373H103 M377 373H440"
          fill="none"
          stroke="#fff"
          strokeWidth="13"
        />
      );
    case "Cat":
      return (
        <path
          d="M14 266L80 279 M10 315L78 307 M466 266L400 279 M470 315L402 307 M64 64L118 102L72 133Z M416 64L362 102L408 133Z"
          stroke="white"
          strokeWidth="11"
          strokeLinecap="round"
          fill="white"
        />
      );
    case "Ticket":
      return (
        <>
          <path
            d="M106 373H376"
            stroke="#fff"
            strokeDasharray="14 12"
            strokeWidth="11"
          />
          <path
            d="M120 417H360"
            stroke="#fff"
            strokeWidth="29"
            strokeDasharray="5 8 4 13 4 6 8 5"
          />
        </>
      );
    default:
      return null;
  }
}
export function ShapeIcon({ shape }: { shape: Shape }) {
  const info = shapes.find((s) => s.name === shape)!;
  const size = info.size * 0.76,
    inset = info.y + (info.size - size) / 2,
    x = 240 - size / 2;
  return (
    <svg viewBox="0 0 480 480" width="45" height="45" aria-hidden="true">
      {info.path && (
        <>
          <path d={info.path} fill="currentColor" />
          <Motif shape={shape} ink="currentColor" />
          <rect
            x={x}
            y={inset}
            width={size}
            height={size}
            rx="17"
            fill="white"
          />
        </>
      )}
      <g
        transform={
          "translate(" + x + " " + inset + ") scale(" + size / 100 + ")"
        }
        fill="currentColor"
      >
        <path d="M9 9H43V43H9Z M57 9H91V43H57Z M9 57H43V91H9Z M57 57H69V69H57Z M79 57H91V91H57V79H79Z" />
        <path
          d="M19 19H33V33H19Z M67 19H81V33H67Z M19 67H33V81H19Z"
          fill="white"
        />
      </g>
    </svg>
  );
}
export function QRArt({
  value,
  shape,
  cloth,
  artRef,
}: {
  value: string;
  shape: Shape;
  cloth?: Finish;
  artRef?: Ref<SVGSVGElement>;
}) {
  const id = "qr" + useId().replace(/[^a-zA-Z0-9]/g, "");
  const { size, y, path } = shapes.find((s) => s.name === shape)!;
  const [top, bottom] = stops(cloth);
  const ink = darken(bottom || top, 0.22);
  return (
    <svg
      className="qrArt"
      width="1440"
      height="1440"
      viewBox="0 0 480 480"
      role="img"
      aria-label={shape + " QR code"}
      ref={artRef}
    >
      <rect width="480" height="480" fill="#fff" />
      {path && (
        <>
          <defs>
            <linearGradient id={id + "ink"} x1="0" x2=".38" y1="0" y2="1">
              <stop stopColor={darken(top, 0.56)} />
              <stop offset="1" stopColor={darken(bottom || top, 0.39)} />
            </linearGradient>
            <pattern
              id={id + "texture"}
              patternUnits="userSpaceOnUse"
              width="60"
              height="60"
            >
              <path
                stroke="white"
                opacity=".93"
                strokeLinecap="round"
                fill="none"
                strokeWidth="5.5"
                d="M5 5h10 M35 5v10 M55 5v10 M5 25h10v10 M35 35h10 M35 45v10 M55 55h-10 M5 55h10"
              />
              <path
                stroke="white"
                strokeWidth="5.5"
                strokeLinecap="round"
                d="M25 5h.01 M15 15h.01 M45 25h.01 M25 25h.01 M5 45h.01 M25 45h.01 M55 35h.01"
              />
            </pattern>
          </defs>
          <path d={path} fill={"url(#" + id + "ink)"} />
          <path
            d={path}
            fill={"url(#" + id + "texture)"}
            stroke={"url(#" + id + "ink)"}
            strokeWidth="4"
          />
          <Motif shape={shape} ink={ink} />
          <rect
            x={240 - size / 2 - 2}
            y={y - 2}
            width={size + 4}
            height={size + 4}
            fill="white"
            rx="16"
          />
        </>
      )}
      <QRCodeSVG
        aria-hidden="true"
        size={size}
        marginSize={4}
        level="M"
        x={240 - size / 2}
        y={y}
        value={value}
        fgColor={ink}
      />
    </svg>
  );
}
