"use client";
import { useState, useRef, useLayoutEffect } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { ArrowLeft, ArrowRight, ArrowUpRight } from "lucide-react";
import { Logo, ThemeButton, ProductMenu } from "./ui";
import { signal } from "./signal";
import { samples, detail, base } from "./data";
import { examples } from "./model";
import { modal } from "./store";
const Light = dynamic(() => import("./light"), { ssr: false });
const order = [10, 2, 7, 12, 1, 5, 0, 4, 11, 6, 3, 8, 9].map(
  (i) => examples[i],
);
const still = (id: string) => base + "/field/sizes/" + id + ".webp";
function Roll({ text }: { text: string }) {
  return (
    <span className="roll">
      <span>{text}</span>
      <span aria-hidden>{text}</span>
    </span>
  );
}
export function Hero() {
  const [idx, setIdx] = useState(6),
    [hover, setHover] = useState(-1),
    strip = useRef<HTMLDivElement>(null);
  const n = hover < 0 ? idx : hover,
    m = order[n],
    s = samples.find((a) => a.id === m.album)!;
  function center(el: HTMLElement, initial = false) {
    const rail = el.parentElement;
    if (rail && rail.scrollWidth > rail.clientWidth)
      rail.scrollTo({
        left: el.offsetLeft + el.offsetWidth / 2 - rail.clientWidth / 2,
        behavior:
          initial || matchMedia("(prefers-reduced-motion:reduce)").matches
            ? "instant"
            : "smooth",
      });
  }
  function pick(i: number) {
    const k = (i + order.length) % order.length;
    setHover(-1);
    setIdx(k);
    center(strip.current!.children[k] as HTMLElement);
  }
  useLayoutEffect(() => {
    const rail = strip.current!;
    // Keep the server-rendered strip centered until it can scroll to the
    // selected frame. Otherwise narrow screens briefly show the first photo.
    rail.dataset.ready = "true";
    let width = 0;
    const align = () => {
      if (!rail.isConnected || rail.clientWidth === width) return;
      width = rail.clientWidth;
      const selected = rail.querySelector<HTMLElement>('[aria-pressed="true"]');
      if (selected) center(selected, true);
    };
    align();
    const observer = new ResizeObserver(align);
    observer.observe(rail, { box: "border-box" });
    return () => observer.disconnect();
  }, []);
  return (
    <section
      className="hero"
      aria-label="AlbumDays"
      onKeyDown={(e) => {
        if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
          e.preventDefault();
          const next =
            (n + (e.key === "ArrowRight" ? 1 : -1) + order.length) %
            order.length;
          if (strip.current?.contains(e.target as Node)) {
            (strip.current.children[next] as HTMLElement).focus({
              preventScroll: true,
            });
          }
          pick(next);
        }
      }}
    >
      <div className="atmos">
        <div
          className="wash"
          style={{ backgroundImage: "url(" + still(m.id) + ")" }}
        />
        <Light index={examples.indexOf(m)} />
      </div>
      <header className="head">
        <div className="headStart">
          <ThemeButton />
          <ProductMenu />
        </div>
        <Logo />
        <Link prefetch={false} className="pill outline" href="/library/">
          <Roll text="My albums" />
          <ArrowUpRight />
        </Link>
      </header>
      <div className="centerpiece">
        <h1>
          <span>
            <span>Collect photos and videos</span>
          </span>{" "}
          <span>
            <span>from guests with a QR code.</span>
          </span>{" "}
          <span>
            <span>One shared album.</span>
          </span>
        </h1>
        <div className="row justify-center">
          <button
            className="pill solid"
            onClick={() => {
              signal("start");
              modal("create");
            }}
          >
            <Roll text="Create album" />
          </button>
          <a className="pill outline" href="#how">
            <Roll text="How it works" />
          </a>
        </div>
      </div>
      <div className="film" role="group" aria-label="Explore sample photos">
        <div
          ref={strip}
          className="strip"
          onMouseLeave={() => {
            if (hover !== -1) setIdx(hover);
            setHover(-1);
          }}
        >
          {order.map((item, i) => {
            const x = i - 6,
              d = Math.abs(n - i),
              active = d === 0;
            return (
              <button
                className="still"
                key={item.id}
                aria-label={"Select " + item.alt}
                aria-pressed={active}
                onClick={() => pick(i)}
                onPointerEnter={(e) => {
                  if (e.pointerType === "mouse") setHover(i);
                }}
                onBlur={() => setHover(-1)}
                onFocus={(e) => {
                  if (e.target.matches(":focus-visible")) pick(i);
                }}
                style={
                  {
                    "--turn": x * 1.85 + "deg",
                    "--arc": x * x * 0.94 + "px",
                    "--rise": active ? "-18%" : d === 1 ? "-6%" : "0%",
                    "--grow": active ? 1.27 : d === 1 ? 1.06 : 1,
                    "--shift": Math.sign(i - n) * (d === 1 ? 18 : 23) + "%",
                    "--delay": Math.abs(x) * 0.035 + "s",
                  } as React.CSSProperties
                }
              >
                <span>
                  <img
                    src={still(item.id)}
                    srcSet={
                      still(item.id) +
                      " 288w, " +
                      item.url +
                      (item.id === "lake" ? " 1672w" : " 619w")
                    }
                    sizes="(max-width: 630px) 21vw, (max-width: 820px) 100px, (max-width: 1960px) 7vw, 144px"
                    alt=""
                    draggable="false"
                    fetchPriority={Math.abs(x) <= 1 ? "high" : "low"}
                  />
                </span>
              </button>
            );
          })}
        </div>
        <div className="filmFoot">
          <Link
            prefetch={false}
            href={detail(s.id)}
            className="sampleOpen"
            title="Open sample album"
          >
            <span key={s.id}>
              {s.name} <ArrowUpRight />
            </span>
            <small>Sample album</small>
          </Link>
          <div className="filmMeta" key={m.id}>
            <span>{s.place}</span>
            <span>
              {new Date(s.date + "T12:00:00").toLocaleDateString("en-GB", {
                day: "numeric",
                month: "short",
                year: "numeric",
              })}
            </span>
          </div>
          <div className="row transport">
            <button
              className="icon"
              aria-label="Previous photo"
              onClick={() => pick(idx - 1)}
            >
              <ArrowLeft />
            </button>
            <span aria-live="polite">
              {String(n + 1).padStart(2, "0")} <i>/</i> 13
            </span>
            <button
              className="icon"
              aria-label="Next photo"
              onClick={() => pick(idx + 1)}
            >
              <ArrowRight />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
