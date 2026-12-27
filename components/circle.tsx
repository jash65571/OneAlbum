"use client";
import { useState, useRef, useEffect } from "react";
import { Check, Plus, ArrowUpRight, ArrowRight } from "lucide-react";
import { Editor } from "./editor";
import { Panel } from "./panel";
import { Swatches } from "./swatches";
import { type Finish, nextColor, stops } from "./colors";
import { tint, Book, coverItem, Roll } from "./print";
import { type Circle, type Album } from "./model";
import { useStore, saveCircle, notify } from "./store";
import Link from "next/link";
const lines = Array.from({ length: 48 }, (_, i) => i);
export function Orbit({
  color = 0,
  mini = false,
  letters = "",
}: {
  color?: Finish;
  mini?: boolean;
  letters?: string;
}) {
  const [top, bottom] = stops(color);
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    const el = ref.current!,
      reduce = matchMedia("(prefers-reduced-motion:reduce)");
    if (mini || reduce.matches) return;
    let frame = 0,
      live = false,
      before = 0,
      stretch = 0,
      aim = 0;
    const paths = Array.from(el.children);
    function draw(time: number) {
      frame = requestAnimationFrame(draw);
      if (time - before < 26) return;
      before = time;
      stretch += (aim - stretch) * 0.1;
      for (let i = 0; i < paths.length; i++) {
        const p = (i / paths.length) * Math.PI * 2;
        const x = Math.sin(p * 3 + time * 0.00125) * 8;
        const y = Math.cos(p * 2 + time * 0.0015) * 6;
        paths[i].setAttribute(
          "transform",
          "rotate(" +
            i * 7.5 +
            " 150 150) translate(" +
            x +
            " " +
            y +
            ") rotate(" +
            (Math.sin(p * 3 + time * 0.001) * 14 + stretch * 18) +
            " 150 150)",
        );
      }
    }
    function move(e: PointerEvent) {
      const box = el.getBoundingClientRect();
      aim = Math.max(
        -1,
        Math.min(1, (e.clientX - box.x - box.width / 2) / box.width),
      );
    }
    function play() {
      cancelAnimationFrame(frame);
      if (live && !document.hidden && !reduce.matches)
        frame = requestAnimationFrame(draw);
    }
    const io = new IntersectionObserver(([e]) => {
      live = e.isIntersecting;
      play();
    });
    io.observe(el);
    document.addEventListener("visibilitychange", play);
    window.addEventListener("pointermove", move);
    reduce.addEventListener("change", play);
    return () => {
      cancelAnimationFrame(frame);
      io.disconnect();
      document.removeEventListener("visibilitychange", play);
      window.removeEventListener("pointermove", move);
      reduce.removeEventListener("change", play);
    };
  }, [mini]);
  return (
    <span
      className={"orbit " + (mini ? "mini" : "")}
      style={tint(color)}
      aria-hidden="true"
    >
      <svg viewBox="0 0 300 300" ref={ref}>
        {lines.map((i) => (
          <ellipse
            key={i}
            cx="150"
            cy="137"
            rx="112"
            ry="88"
            fill="none"
            transform={"rotate(" + i * 7.5 + " 150 150)"}
            strokeWidth={mini ? 4 : 1.3}
            stroke={
              bottom
                ? "color-mix(in srgb, " +
                  top +
                  " " +
                  (50 + 50 * Math.sin((i * Math.PI) / 24)) +
                  "%, " +
                  bottom +
                  ")"
                : "currentColor"
            }
            opacity={0.35 + 0.33 * Math.sin(i * 0.39 + 0.3)}
          />
        ))}
      </svg>
      {letters && <b key={letters}>{letters}</b>}
    </span>
  );
}
export function CircleForm({ c, close }: { c?: Circle; close: () => void }) {
  const { circles, albums, media } = useStore();
  const [name, rename] = useState(c?.name || ""),
    [color, dye] = useState<Finish>(() =>
      c ? (c.color ?? 0) : nextColor(circles.map((x) => x.color)),
    ),
    [err, fail] = useState(""),
    [busy, run] = useState(false),
    [panel, open] = useState(false);
  const [previous] = useState(
      () =>
        new Set(
          c ? albums.filter((a) => a.circle === c.id).map((a) => a.id) : [],
        ),
    ),
    [selected, pick] = useState(previous);
  const covers = albums.filter((a) => selected.has(a.id));
  function toggle(a: Album) {
    const next = new Set(selected);
    if (next.has(a.id)) next.delete(a.id);
    else next.add(a.id);
    pick(next);
  }
  const dismiss = () => open(false);
  async function submit() {
    if (!name.trim()) return fail("Name your circle to continue.");
    if (
      circles.some(
        (x) =>
          x.id !== c?.id && x.name.toLowerCase() === name.trim().toLowerCase(),
      )
    )
      return fail("You already have a circle with that name.");
    run(true);
    try {
      await Promise.all([
        saveCircle(
          {
            version: c?.version,
            id: c?.id || crypto.randomUUID(),
            name: name.trim(),
            color,
          },
          previous,
          selected,
        ),
        new Promise((r) =>
          setTimeout(
            r,
            matchMedia("(prefers-reduced-motion:reduce)").matches ? 0 : 450,
          ),
        ),
      ]);
      close();
      notify(c ? "Circle updated" : "Circle created");
    } catch {
      run(false);
      fail("Could not save this circle. Refresh and try again.");
    }
  }
  return (
    <Editor
      title={c ? "Edit circle" : "New circle"}
      action={c ? "Save changes" : "Create circle"}
      close={close}
      busy={busy}
      submit={submit}
      error={err}
      color={color}
      panel={panel}
      dismiss={dismiss}
    >
      <div className="circleWork">
        <div className="kinetic">
          <Orbit color={color} letters={covers.length ? "" : initials(name)} />
          {!!covers.length && (
            <div className="microBooks">
              {covers
                .slice(0, 3)
                .reverse()
                .map((a) => (
                  <div key={a.id}>
                    <Book a={a} item={coverItem(a, media)} />
                  </div>
                ))}
            </div>
          )}
        </div>
        <input
          name="name"
          aria-label="Circle name"
          maxLength={60}
          placeholder="Name your circle"
          value={name}
          onChange={(e) => {
            rename(e.target.value);
            fail("");
          }}
        />
        <p>
          {albums.length
            ? "Choose the albums you want to keep together."
            : "You can add albums to this circle later."}
        </p>
        <Swatches
          title="Circle color"
          used={circles.map((x) => x.color)}
          value={color}
          update={dye}
        />
        {albums.length > 0 && (
          <button
            className="pill outline"
            type="button"
            onClick={() => open(true)}
          >
            <Plus />
            <Roll
              text={
                selected.size
                  ? selected.size + (selected.size === 1 ? " album" : " albums")
                  : "Choose albums"
              }
            />
          </button>
        )}
      </div>
      {panel && (
        <Panel title="Choose albums" close={dismiss}>
          <div className="pickAlbums">
            {albums.map((a) => {
              const old = circles.find(
                (x) => x.id === a.circle && x.id !== c?.id,
              );
              return (
                <button
                  type="button"
                  key={a.id}
                  aria-pressed={selected.has(a.id)}
                  onClick={() => toggle(a)}
                >
                  <Book a={a} item={coverItem(a, media)} />
                  <span>
                    {a.name}
                    {old && <small>Moves from {old.name}</small>}
                  </span>
                  {selected.has(a.id) ? <Check /> : <Plus />}
                </button>
              );
            })}
          </div>
        </Panel>
      )}
    </Editor>
  );
}
export function initials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((s) => Array.from(s)[0] || "")
    .join("")
    .toUpperCase();
}
export function CircleList() {
  const { circles, albums } = useStore();
  return (
    <div className="circleShelf">
      {circles.map((c) => {
        const n = albums.filter((a) => a.circle === c.id).length;
        return (
          <Link key={c.id} href={"/library/?circle=" + c.id}>
            <Orbit color={c.color} mini letters={initials(c.name)} />
            <div>
              <strong>{c.name}</strong>
              <small>
                {n} {n === 1 ? "album" : "albums"}
              </small>
            </div>
            <ArrowUpRight />
          </Link>
        );
      })}
    </div>
  );
}
