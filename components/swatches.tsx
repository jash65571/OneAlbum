"use client";
import { useState, type PointerEvent, type CSSProperties } from "react";
import { ArrowRightLeft, Plus, RotateCcw, Shuffle } from "lucide-react";
import {
  cloths,
  nextColor,
  partner,
  stops,
  fromHSV,
  toHSV,
  parseHex,
  type Finish,
  type HSV,
} from "./colors";
import { tint } from "./print";
import { Panel } from "./panel";

type Props = {
  value: Finish;
  used: (Finish | undefined)[];
  update: (color: Finish) => void;
  title?: string;
};
export function Swatches({
  value,
  update,
  used,
  title = "Cover color",
}: Props) {
  const [open, toggle] = useState(false);
  const custom = typeof value !== "number";
  return (
    <>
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
        <button
          type="button"
          className="spectrum"
          aria-label="More colors"
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-pressed={custom}
          onClick={() => toggle(true)}
          style={tint(value)}
        >
          <span>
            <Plus />
          </span>
          <small aria-hidden="true">More colors</small>
        </button>
      </div>
      {open && (
        <Mixer
          title={title}
          value={value}
          used={used}
          update={update}
          close={() => toggle(false)}
        />
      )}
    </>
  );
}

function Mixer({
  value,
  title,
  used,
  update,
  close,
}: Props & { title: string; close: () => void }) {
  const [original] = useState(value);
  const [top, bottom] = stops(value);
  const [end, select] = useState(0);
  const [other, remember] = useState(bottom);
  const [draft, write] = useState<string | null>(null);
  const [hsv, set] = useState(() => toHSV(top));
  const active = end && bottom ? bottom : top;
  const [recent, track] = useState<Finish[]>([]);
  const gradient = !!bottom;
  const { h, s, v } = hsv;
  const invalid = draft !== null && !parseHex(draft);

  function show(color: Finish, index = 0) {
    const pair = stops(color);
    update(color);
    select(index);
    set(toHSV(pair[index] || pair[0]));
    write(null);
  }
  function mode(blend: boolean) {
    if (blend === gradient) return;
    if (!blend) {
      remember(bottom);
      show(top);
    } else show([top, other || partner(top)], 1);
  }
  function change(next: HSV, hex = fromHSV(next)) {
    set(next);
    write(null);
    update(bottom ? (end ? [top, hex] : [hex, bottom]) : hex);
  }
  function shuffle() {
    const history = [...recent, value];
    const base = nextColor([...used, ...history]);
    const hex = stops(base)[0];
    track(history);
    show(gradient ? [hex, partner(hex)] : base);
  }
  function drag(e: PointerEvent<HTMLDivElement>) {
    const el = e.currentTarget;
    if (e.type === "pointerdown") {
      if (!e.isPrimary || e.button !== 0) return;
      el.setPointerCapture(e.pointerId);
    } else if (!el.hasPointerCapture(e.pointerId)) return;
    const r = el.getBoundingClientRect();
    const clamp = (n: number) => Math.min(1, Math.max(0, n));
    change({
      h,
      s: clamp((e.clientX - r.left) / r.width),
      v: clamp(1 - (e.clientY - r.top) / r.height),
    });
  }
  function hex(text: string, commit = false) {
    const parsed = parseHex(text);
    if (parsed && (text.replace("#", "").length === 6 || commit))
      change(toHSV(parsed), parsed);
    if (!commit) write(text);
    else write(null);
  }
  const reset = () => {
    remember(stops(original)[1]);
    show(original);
  };
  return (
    <Panel className="colorSheet" title={title} close={close} cancel={reset}>
      <div className="mix">
        <div className="mixHeader">
          <div className="mixTabs" data-blend={gradient}>
            <button
              type="button"
              aria-pressed={!gradient}
              onClick={() => mode(false)}
            >
              Solid
            </button>
            <button
              type="button"
              aria-pressed={gradient}
              onClick={() => mode(true)}
            >
              Gradient
            </button>
          </div>
          <button
            type="button"
            aria-label="Shuffle colors"
            title="Shuffle colors"
            className="mixIcon shuffle"
            onClick={shuffle}
          >
            <Shuffle />
          </button>
        </div>
        {bottom && (
          <div className="mixStops">
            <div
              style={{
                background:
                  "linear-gradient(to right," + top + "," + bottom + ")",
              }}
            >
              {[top, bottom].map((color, i) => (
                <button
                  key={i}
                  type="button"
                  aria-label={i ? "Bottom color" : "Top color"}
                  aria-pressed={end === i}
                  style={{ backgroundColor: color }}
                  onClick={() => show(value, i)}
                />
              ))}
            </div>
            <button
              type="button"
              className="mixIcon swap"
              aria-label="Swap colors"
              title="Swap colors"
              onClick={() => show([bottom, top], 1 - end)}
            >
              <ArrowRightLeft />
            </button>
          </div>
        )}
        <div
          className="mixPlane"
          style={{ backgroundColor: "hsl(" + h + " 100% 50%)" }}
          onPointerDown={drag}
          onPointerMove={drag}
        >
          <i
            style={{
              left: s * 100 + "%",
              top: (1 - v) * 100 + "%",
              backgroundColor: active,
            }}
          />
          <input
            type="range"
            aria-label="Saturation"
            min="0"
            max="100"
            step="1"
            value={Math.round(s * 100)}
            onChange={(e) => change({ ...hsv, s: +e.target.value / 100 })}
          />
          <input
            type="range"
            aria-label="Brightness"
            min="0"
            max="100"
            step="1"
            value={Math.round(v * 100)}
            onChange={(e) => change({ ...hsv, v: +e.target.value / 100 })}
          />
        </div>
        <div
          className="hueBar"
          style={{ "--tone": "hsl(" + h + " 100% 50%)" } as CSSProperties}
        >
          <input
            type="range"
            min="0"
            max="360"
            aria-label="Hue"
            value={Math.round(h)}
            onChange={(e) => change({ ...hsv, h: +e.target.value })}
          />
        </div>
        <div className="mixFooter">
          <label className="hex">
            <i style={{ backgroundColor: active }} />
            <input
              type="text"
              aria-label="Hex color"
              spellCheck={false}
              autoComplete="off"
              maxLength={7}
              aria-invalid={invalid}
              value={draft ?? active.toUpperCase()}
              onFocus={(e) => e.target.select()}
              onChange={(e) => hex(e.target.value)}
              onBlur={(e) => {
                if (draft !== null) hex(e.target.value, true);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  e.currentTarget.blur();
                }
              }}
            />
          </label>
          <button type="button" className="revertColor" onClick={reset}>
            <RotateCcw />
            Reset
          </button>
        </div>
      </div>
    </Panel>
  );
}
