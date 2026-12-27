"use client";
import { signal } from "./signal";
import { base } from "./data";
import { useEffect, useRef } from "react";
import { Plus, QrCode, Download } from "lucide-react";
import { photos } from "./data";
import { modal } from "./store";
const chapters = [
  [
    "Start an album",
    "Name the occasion, pick a date and add your first photos or videos.",
    "Birthday candles",
    "Birthday nights",
    Plus,
  ],
  [
    "Bring everyone in",
    "Send a link or print a QR code. Friends can pick their favorites and send the originals back to you.",
    "Graduates throwing caps in the air",
    "Graduation",
    QrCode,
  ],
  [
    "Keep the originals",
    "Choose your favorites, watch them as a slideshow or save the entire album as a ZIP.",
    "Skiing fresh powder",
    "Ski weekends",
    Download,
  ],
  [
    "Make it a tradition",
    "Group albums into circles for your friends and family, from the first gig to the annual reunion.",
    "Festival crowd at twilight",
    "Live music",
    Plus,
  ],
] as const;
export function Story() {
  const main = useRef<HTMLElement>(null);
  useEffect(() => {
    let disposed = false,
      clean = () => {};
    async function run() {
      const [{ gsap }, { ScrollTrigger }] = await Promise.all([
        import("gsap"),
        import("gsap/ScrollTrigger"),
      ]);
      if (disposed) return;
      gsap.registerPlugin(ScrollTrigger);
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        const root = main.current!;
        gsap.fromTo(
          ".supper img",
          { scale: 0.43 },
          {
            scale: 1,
            ease: "none",
            scrollTrigger: {
              trigger: ".supper",
              start: "top 88%",
              end: "top 8%",
              scrub: 0.6,
            },
          },
        );
        gsap.from(root.querySelectorAll(".titleMask>span"), {
          yPercent: 110,
          stagger: 0.085,
          duration: 0.75,
          ease: "power3.out",
          scrollTrigger: { trigger: root, start: "top 83%", once: true },
        });
        gsap.from(root.querySelectorAll(".steps article"), {
          clipPath: "inset(0 0 100% 0)",
          stagger: 0.13,
          duration: 0.7,
          ease: "power2.out",
          scrollTrigger: { trigger: ".steps", start: "top 86%", once: true },
        });
      });
      mm.add(
        "(min-width: 861px) and (prefers-reduced-motion: no-preference)",
        () => {
          const track = main.current!.querySelector(
            ".storyTrack",
          ) as HTMLElement;
          const line = gsap.timeline({
            scrollTrigger: {
              trigger: ".gallery",
              start: "top top",
              end: () => "+=" + window.innerWidth * 0.86,
              pin: true,
              scrub: 0.65,
              invalidateOnRefresh: true,
            },
          });
          line.fromTo(
            track,
            { x: 0 },
            {
              x: () =>
                Math.min(0, window.innerWidth * 0.92 - track.scrollWidth),
              ease: "none",
              duration: 1,
            },
            0,
          );
          line.fromTo(
            ".storyCard img",
            { scale: 1.12 },
            { scale: 1, duration: 1 },
            0,
          );
          line.fromTo(
            ".storyCard",
            { rotation: (i) => (i % 2 ? 3 : -3) },
            {
              rotation: (i) => (i % 2 ? -2 : 2),
              stagger: 0.05,
              duration: 0.85,
            },
            0,
          );
        },
      );
      clean = () => mm.revert();
    }
    run().catch(() => {});
    return () => {
      disposed = true;
      clean();
    };
  }, []);
  return (
    <section ref={main}>
      <div className="stepsWrap">
        <div className="eyebrow">Three steps</div>
        <h2>
          <span className="titleMask">
            <span>From every camera roll</span>
          </span>{" "}
          <span className="titleMask">
            <span>
              to <em>one place.</em>
            </span>
          </span>
        </h2>
        <figure className="supper">
          <img
            width="1817"
            height="866"
            loading="lazy"
            src={photos + "supper.webp"}
            srcSet={
              base +
              "/field/sizes/supper.webp 920w, " +
              photos +
              "supper.webp 1817w"
            }
            sizes="100vw"
            alt="Friends laughing over dinner on a rooftop at dusk"
          />
        </figure>
        <div className="steps">
          {chapters.slice(0, 3).map(([title, desc, , , Icon], i) => (
            <article key={title}>
              <div className="row between">
                <Icon />
                <small>0{i + 1}</small>
              </div>
              <h3>{title}</h3>
              <p>{desc}</p>
            </article>
          ))}
        </div>
      </div>
      <div id="occasions" className="gallery">
        <div className="row between">
          <h2>
            For <em>every occasion.</em>
          </h2>
          <button
            className="pill outline"
            onClick={() => {
              signal("start");
              modal("create");
            }}
          >
            Start yours <Plus />
          </button>
        </div>
        <div
          className="storyTrack"
          role="region"
          tabIndex={0}
          aria-label="Occasions"
          onKeyDown={(e) => {
            if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
              e.preventDefault();
              const d = e.key === "ArrowRight" ? 1 : -1;
              const behavior = matchMedia("(prefers-reduced-motion: reduce)")
                .matches
                ? "instant"
                : "smooth";
              if (e.currentTarget.scrollWidth > e.currentTarget.clientWidth)
                e.currentTarget.scrollBy({
                  left: d * innerWidth * 0.65,
                  behavior,
                });
              else
                window.scrollBy({
                  top: d * innerWidth * 0.36,
                  behavior,
                });
            }
          }}
        >
          {chapters.map(([, , alt, name], i) => (
            <figure className="storyCard" key={alt}>
              <div>
                <img
                  loading="lazy"
                  src={photos + "story" + i + ".webp"}
                  alt={alt}
                />
              </div>
              <figcaption>{name}</figcaption>
            </figure>
          ))}
        </div>
      </div>
    </section>
  );
}
