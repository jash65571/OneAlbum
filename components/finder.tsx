"use client";

import {
  useState,
  useRef,
  useEffect,
  useMemo,
  memo,
  type PointerEvent,
  type KeyboardEvent,
} from "react";
import { useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  CalendarDays,
  CornerDownLeft,
  Heart,
  HelpCircle,
  Images,
  Moon,
  Plus,
  Search,
  Settings,
  Sun,
  Trash2,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { modal, theme, useStore } from "./store";
import { demos, type Album, type Circle, type Media } from "./model";
import { Book, coverItem, tint } from "./print";
import { Orbit, initials } from "./circle";
import { detail, fmt } from "./data";

type Result = {
  id: string;
  label: string;
  group: string;
  info: string;
  note: string;
  terms?: string;
  album?: Album;
  cover?: Media;
  circle?: Circle;
  icon?: LucideIcon;
  run: () => void;
};
const Art = memo(function Art({ result: r }: { result: Result }) {
  if (r.album) return <Book a={r.album} item={r.cover} />;
  if (r.circle)
    return (
      <Orbit mini color={r.circle.color} letters={initials(r.circle.name)} />
    );
  const Icon = r.icon!;
  return <Icon />;
});
function shade(r: Result) {
  return tint(r.album?.cloth ?? r.circle?.color ?? 5);
}
function previewMove(e: PointerEvent<HTMLButtonElement>) {
  if (
    e.pointerType !== "mouse" ||
    matchMedia("(prefers-reduced-motion:reduce)").matches
  )
    return;
  const el = e.currentTarget,
    rect = el.getBoundingClientRect();
  el.style.setProperty(
    "--pitch",
    (0.5 - (e.clientY - rect.top) / rect.height) * 14 + "deg",
  );
  el.style.setProperty(
    "--yaw",
    ((e.clientX - rect.left) / rect.width - 0.5) * 19 + "deg",
  );
}
const normalize = (s: string) =>
  s
    .toLocaleLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
export function Palette() {
  const [term, setTerm] = useState(""),
    [pos, pick] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null),
    input = useRef<HTMLInputElement>(null),
    list = useRef<HTMLDivElement>(null);
  const { albums, circles, media, dark } = useStore(),
    router = useRouter();
  useEffect(() => {
    const d = dialog.current!;
    d.showModal();
    input.current?.focus({ preventScroll: true });
    const viewport = window.visualViewport;
    function fit() {
      d.style.setProperty("--screen", (viewport?.height || innerHeight) + "px");
    }
    fit();
    viewport?.addEventListener("resize", fit);
    return () => {
      viewport?.removeEventListener("resize", fit);
      d.close();
    };
  }, []);
  function leave(action: () => void = () => modal()) {
    const d = dialog.current!;
    if (d.classList.contains("leaving")) return;
    d.classList.add("leaving");
    if (matchMedia("(prefers-reduced-motion:reduce)").matches) action();
    else setTimeout(action, 155);
  }
  const all = useMemo(() => {
    function go(url: string) {
      return () => {
        modal();
        router.push(url);
      };
    }
    const files = new Map<string, Media[]>();
    for (const file of media) {
      if (!files.has(file.album)) files.set(file.album, []);
      files.get(file.album)!.push(file);
    }
    function book(a: Album): Result {
      const items = files.get(a.id) || [],
        date = fmt(a.date),
        place = a.place || a.type;
      const count = items.length + (items.length === 1 ? " file" : " files");
      return {
        id: a.id,
        label: a.name,
        group: a.sample ? "Sample albums" : "My albums",
        info: place + " · " + date,
        note: count,
        terms: [
          place,
          a.type,
          a.date,
          date,
          a.sample ? "sample example" : "album",
        ].join(" "),
        album: a,
        cover: coverItem(a, items),
        run: go(detail(a.id)),
      };
    }
    const result: Result[] = albums.map(book);
    for (const c of circles) {
      const count = albums.filter((a) => a.circle === c.id).length;
      result.push({
        id: c.id,
        label: c.name,
        group: "Circles",
        info: count + (count === 1 ? " album" : " albums"),
        note: "Circle",
        circle: c,
        terms: "circle",
        run: go("/library/?circle=" + c.id),
      });
    }
    result.push(...demos.map(book));
    function shortcut(
      label: string,
      icon: LucideIcon,
      note: string,
      run: () => void,
      terms = "",
    ) {
      result.push({
        id: "action-" + label,
        label,
        icon,
        group: "Shortcuts",
        info: "",
        note,
        run,
        terms,
      });
    }
    shortcut(
      "Create an album",
      Plus,
      "Choose a cover and add photos.",
      () => modal("create"),
      "new album",
    );
    shortcut("My albums", Images, "Browse your library.", go("/library/"));
    shortcut(
      "Circles",
      Users,
      "Group related albums.",
      go("/library/?view=circles"),
    );
    shortcut(
      "Favorites",
      Heart,
      "Revisit saved photos and videos.",
      go("/library/?view=favorites"),
    );
    shortcut(
      "Timeline",
      CalendarDays,
      "Browse by date added.",
      go("/library/?view=timeline"),
    );
    shortcut(
      "Trash",
      Trash2,
      "Restore files and albums.",
      go("/library/?view=trash"),
      "deleted recover restore",
    );
    shortcut(
      "Settings",
      Settings,
      "Change your name or appearance.",
      go("/library/?view=settings"),
    );
    shortcut(
      "Switch theme",
      dark ? Sun : Moon,
      dark ? "Use light mode." : "Use dark mode.",
      () => {
        modal();
        theme();
      },
      "dark light mode",
    );
    shortcut(
      "Help center",
      HelpCircle,
      "Find answers about AlbumDays.",
      go("/help/"),
    );
    return result;
  }, [albums, circles, media, dark, router]);
  const query = normalize(term.trim());
  const results = useMemo(() => {
    if (!query) return all;
    const direct: Result[] = [],
      related: Result[] = [];
    for (const item of all) {
      if (normalize(item.label).includes(query)) direct.push(item);
      else if (normalize(item.terms || "").includes(query)) related.push(item);
    }
    return [...direct, ...related];
  }, [query, all]);
  const index = Math.min(pos, results.length - 1),
    active = results[index],
    single = results.length === 1;
  function search(value: string) {
    setTerm(value);
    pick(0);
    if (list.current) list.current.scrollTop = 0;
  }
  function key(e: KeyboardEvent<HTMLInputElement>) {
    if (e.nativeEvent.isComposing || !active) return;
    if (e.key === "Enter") {
      e.preventDefault();
      leave(active.run);
    }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const next =
        (index + (e.key === "ArrowDown" ? 1 : -1) + results.length) %
        results.length;
      pick(next);
      document
        .getElementById("match-" + next)
        ?.scrollIntoView({ block: "nearest", behavior: "instant" });
    }
  }
  return (
    <dialog
      ref={dialog}
      className={"finder" + (single ? " singleHit" : "")}
      data-size={
        results.length === 0
          ? "empty"
          : results.length === 1
            ? "single"
            : results.length < 5
              ? "short"
              : "full"
      }
      aria-label="Quick search"
      onCancel={(e) => {
        e.preventDefault();
        leave();
      }}
      onClick={(e) => {
        if (e.target === dialog.current) leave();
      }}
    >
      <div className="finderInside">
        <div className="finderHead">
          <Search />
          <input
            ref={input}
            aria-label="Find albums, circles and actions"
            role="combobox"
            aria-autocomplete="list"
            aria-controls="matches"
            aria-expanded={true}
            aria-activedescendant={active ? "match-" + index : undefined}
            placeholder="Find albums, circles and actions"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            value={term}
            onChange={(e) => search(e.target.value)}
            onKeyDown={key}
          />
          {term && (
            <button
              aria-label="Clear search"
              className="eraseTerm"
              onClick={() => {
                search("");
                input.current?.focus();
              }}
            >
              <X />
            </button>
          )}
          <button
            className="exitFinder"
            aria-label="Esc · Close search"
            aria-keyshortcuts="Escape"
            onClick={() => leave()}
          >
            <span aria-hidden="true">Esc</span>
            <span className="closeWord">Close</span>
            <X />
          </button>
        </div>
        <div className="finderBody">
          <div
            ref={list}
            id="matches"
            role="listbox"
            aria-label="Search results"
            className="matchList"
            onScroll={(e) => {
              const list = e.currentTarget;
              list.classList.toggle(
                "atEnd",
                list.scrollHeight - list.scrollTop - list.clientHeight < 6,
              );
            }}
          >
            {results.map((r, i) => (
              <div key={r.id} className="findGroup">
                {(i === 0 || results[i - 1].group !== r.group) && (
                  <div className="matchGroup" role="presentation">
                    {r.group}
                  </div>
                )}
                <button
                  id={"match-" + i}
                  role="option"
                  aria-selected={i === index}
                  tabIndex={-1}
                  className={"findRow" + (r.icon ? " findAction" : "")}
                  style={shade(r)}
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseMove={() => {
                    if (index !== i) pick(i);
                  }}
                  onClick={() => leave(r.run)}
                >
                  <div className="findThumb" aria-hidden="true">
                    <Art result={r} />
                  </div>
                  <div className="findWords">
                    <strong>{r.label}</strong>
                    {r.info && <small>{r.info}</small>}
                    {single && <small>{r.note}</small>}
                  </div>
                  <ArrowUpRight />
                </button>
              </div>
            ))}
          </div>
          {active ? (
            <button
              className={"proof" + (active.icon ? " isShortcut" : "")}
              style={shade(active)}
              tabIndex={-1}
              onClick={() => leave(active.run)}
              onPointerMove={previewMove}
              onPointerLeave={(e) => {
                e.currentTarget.style.removeProperty("--yaw");
                e.currentTarget.style.removeProperty("--pitch");
              }}
            >
              <div className="sr-only">
                Open {active.album ? "" : active.label}
              </div>
              <div
                className="proofArt"
                key={active.id}
                aria-hidden={!active.album}
              >
                <div>
                  <Art result={active} />
                </div>
              </div>
              {!single && <span key={"info-" + active.id}>{active.note}</span>}
            </button>
          ) : (
            <div className="finderEmpty" role="status">
              <Search />
              <strong>No matches</strong>
              <span>Try a name, place or date.</span>
            </div>
          )}
        </div>
        <div className="finderFoot">
          <span role="status">
            {query
              ? results.length + (single ? " result" : " results")
              : "Quick search"}
          </span>
          {results.length > 1 && (
            <span className="findKeys">
              <ArrowUp />
              <ArrowDown /> Navigate
            </span>
          )}
          {active && (
            <button onClick={() => leave(active.run)}>
              {active.icon ? "Select" : "Open"}
              <CornerDownLeft />
            </button>
          )}
        </div>
      </div>
    </dialog>
  );
}
