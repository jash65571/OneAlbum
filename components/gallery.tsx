"use client";
import { preference } from "./store";
import {
  useState,
  useEffect,
  useRef,
  useMemo,
  type CSSProperties,
} from "react";
import {
  Check,
  Heart,
  Play,
  Search,
  X,
  Grid2X2,
  Grid3X3,
  CircleCheck,
  RotateCcw,
  ArrowUpRight,
  CheckCheck,
} from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { type Media, type Album, demos, select } from "./model";
import { notify, useStore, like, restore } from "./store";
import { Book, Roll, tint, coverItem } from "./print";
import { Empty, Thumb, Viewer } from "./media";
import { detail } from "./data";
import { similar } from "./similar";
import { usePicking } from "./picking";
import { Tiles, windowThreshold } from "./tiles";
import {
  People,
  Avatar,
  DownloadFiles,
  PickBar,
  Review,
  fileCount,
  fileSize,
} from "./pick-tools";

export const dateLabel = (date: number) =>
  new Date(date).toLocaleDateString("en-US", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
export function Gallery({
  items,
  album,
  readOnly = false,
  previewOnly = false,
  group = false,
  trash = false,
}: {
  items: Media[];
  album?: Album;
  readOnly?: boolean;
  previewOnly?: boolean;
  group?: boolean;
  trash?: boolean;
}) {
  const [q, query] = useState(""),
    [filter, type] = useState("All"),
    [people, choose] = useState<string[]>([]);
  const [id, open] = useState(""),
    [slide, setSlide] = useState(false),
    [more, tools] = useState(false);
  const [density, compact] = useState<"auto" | "tight" | "large">("auto"),
    [review, inspect] = useState<"review" | "confirm" | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const origin = useRef<CSSProperties | undefined>(undefined);
  const albums = useStore((s) => s.albums);
  const grid = useStore((s) => s.profile?.grid);
  const media = useStore((s) => s.media);
  const books = useMemo(
    () => new Map([...albums, ...demos].map((a) => [a.id, a])),
    [albums],
  );
  useEffect(() => {
    try {
      const saved = grid || localStorage.getItem("oa-grid");
      if (saved === "tight" || saved === "large") compact(saved);
    } catch {}
  }, [grid]);
  const { names, list, groups } = useMemo(() => {
    const names = new Map<string, number>();
    for (const m of items) names.set(m.by, (names.get(m.by) || 0) + 1);
    const namesInUse = people.filter((n) => names.has(n));
    const candidates = items.filter(
      (m) => !namesInUse.length || namesInUse.includes(m.by),
    );
    const matches = select(
      candidates,
      filter === "Similar" ? "All" : filter,
      q,
      album ? undefined : books,
    );
    const groups = new Map<string, Media[]>();
    if (filter === "Similar") {
      similar(matches).forEach((items, i) => groups.set(String(i + 1), items));
    } else
      for (const m of matches) {
        const key = trash ? m.album : group ? dateLabel(m.date) : "all";
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key)!.push(m);
      }
    return { names, list: Array.from(groups.values()).flat(), groups };
  }, [items, people, q, filter, album, books, group, trash]);
  function requestDelete(files: Media[]) {
    if (!readOnly && files.some((m) => !m.url)) inspect("confirm");
  }
  const selection = usePicking(list, requestDelete, previewOnly);
  const { picked, selected, active, clear } = selection;
  useEffect(() => {
    if (people.some((n) => !names.has(n)))
      choose(people.filter((n) => names.has(n)));
    if (!selected.length && review) inspect(null);
  }, [names, people, selected.length, review]);
  function show(m: Media, play = false, target?: HTMLElement) {
    const rect = target?.getBoundingClientRect();
    origin.current = rect
      ? ({
          "--frame":
            "inset(" +
            rect.top +
            "px " +
            (innerWidth - rect.right) +
            "px " +
            (innerHeight - rect.bottom) +
            "px " +
            rect.left +
            "px round 9px)",
          "--from-x": rect.left + rect.width / 2 - innerWidth / 2 + "px",
          "--from-y": rect.top + rect.height / 2 - innerHeight / 2 + "px",
          "--zoom": Math.min(
            1,
            Math.max(rect.width / innerWidth, rect.height / innerHeight) * 1.3,
          ),
        } as CSSProperties)
      : undefined;
    open(m.id);
    setSlide(play);
  }
  function reset() {
    query("");
    type("All");
    choose([]);
  }
  function from(person: string) {
    reset();
    choose([person]);
    selection.root.current?.scrollIntoView({
      block: "start",
      behavior: matchMedia("(prefers-reduced-motion:reduce)").matches
        ? "instant"
        : "smooth",
    });
  }
  const name = album?.name || "AlbumDays";
  const filtered = !!q || filter !== "All" || !!people.length;
  const dense =
    density === "auto" ? items.length >= windowThreshold : density === "tight";
  const sizeTitle = dense ? "Large thumbnails" : "Compact grid";
  const shown = more || !!q || filter !== "All";
  return (
    <div
      className={
        "photoLibrary" +
        (active ? " picking" : "") +
        (dense ? " tight" : "") +
        (trash ? " inTrash" : "")
      }
      style={tint(album?.cloth)}
      ref={selection.root}
    >
      {!items.length ? (
        <Empty
          title="Nothing here yet"
          desc={
            readOnly
              ? "The host hasn’t shared any items yet."
              : "Photos and videos you add will appear here."
          }
        />
      ) : (
        <>
          <div className="photoControls">
            {!previewOnly && (
              <People
                items={items}
                people={names}
                chosen={people}
                choose={choose}
              />
            )}
            <div className={"toolRail" + (shown ? " editing" : "")}>
              <div className="photoTools">
                {!previewOnly && (
                  <button
                    className="findFiles"
                    aria-label="Search and filter"
                    aria-expanded={shown}
                    title={shown ? "Close search" : "Search and filter"}
                    onClick={() => {
                      if (shown) {
                        query("");
                        type("All");
                        tools(false);
                      } else {
                        tools(true);
                        requestAnimationFrame(() => input.current?.focus());
                      }
                    }}
                  >
                    {shown ? (
                      <X />
                    ) : (
                      <>
                        <Search />
                        <span>Search</span>
                      </>
                    )}
                  </button>
                )}
                {shown ? (
                  <div className="findInput">
                    <Search />
                    <input
                      ref={input}
                      value={q}
                      aria-label="Search files"
                      placeholder={
                        album
                          ? items.some((m) => m.remote)
                            ? "File, contributor, camera or note"
                            : "Filename or contributor"
                          : "Album, file or contributor"
                      }
                      onChange={(e) => query(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Escape") {
                          query("");
                          type("All");
                          tools(false);
                        }
                      }}
                    />
                    {q && (
                      <button
                        aria-label="Clear search"
                        onClick={() => {
                          query("");
                          input.current?.focus();
                        }}
                      >
                        Clear
                      </button>
                    )}
                  </div>
                ) : (
                  <>
                    <button
                      aria-label={sizeTitle}
                      title={sizeTitle}
                      onClick={() => {
                        compact(dense ? "large" : "tight");
                        void preference({
                          grid: dense ? "large" : "tight",
                        }).catch(() => notify("Grid sync failed."));
                        try {
                          localStorage.setItem(
                            "oa-grid",
                            dense ? "large" : "tight",
                          );
                        } catch {}
                      }}
                    >
                      {dense ? <Grid2X2 /> : <Grid3X3 />}
                      <span className="toolCaption">
                        {dense ? "Large" : "Compact"}
                      </span>
                    </button>
                    {!trash && (
                      <button
                        aria-label="Slideshow"
                        title="Slideshow"
                        disabled={list.length < 2}
                        onClick={() => show(list[0], true)}
                      >
                        <Play />
                        <span className="toolCaption">Slideshow</span>
                      </button>
                    )}
                    {!previewOnly && (
                      <>
                        <DownloadFiles
                          items={list}
                          name={name}
                          filtered={filtered}
                        />
                        <button
                          className="selectMode"
                          aria-pressed={active}
                          disabled={!list.length}
                          title="Drag to select or hold a photo on touchscreens"
                          onClick={() =>
                            active ? clear() : selection.activate(true)
                          }
                        >
                          {active ? <X /> : <CircleCheck />}
                          <Roll text={active ? "Cancel" : "Select"} />
                        </button>
                      </>
                    )}
                  </>
                )}
              </div>
              {shown && (
                <div
                  className="typeRail"
                  role="group"
                  aria-label="Filter media"
                >
                  {[
                    "All",
                    "Photo",
                    "Video",
                    ...(readOnly ? [] : ["Favorites"]),
                    ...(!readOnly &&
                    !trash &&
                    items.some((m) => m.info?.fingerprint || m.digest)
                      ? ["Similar"]
                      : []),
                  ].map((k) => (
                    <button
                      aria-pressed={filter === k}
                      key={k}
                      onClick={() => type(k)}
                    >
                      {filter === k && (
                        <motion.span
                          className="typePlate"
                          layoutId="fileType"
                          transition={{
                            type: "spring",
                            stiffness: 440,
                            damping: 35,
                          }}
                        />
                      )}
                      {k === "All"
                        ? "All media"
                        : k === "Favorites" || k === "Similar"
                          ? k
                          : k + "s"}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
          {filtered && !!list.length && (
            <div className="resultLine">
              <span>{fileCount(list)}</span>
              <button onClick={reset}>
                Clear filters <X />
              </button>
              <button onClick={() => selection.group(list)}>
                <CheckCheck />
                {selected.length === list.length
                  ? "Deselect results"
                  : "Select results"}
              </button>
            </div>
          )}
          {Array.from(groups, ([key, entries]) => {
            const book = trash ? books.get(key) : undefined;
            const marked = entries.every((m) => picked.has(m.id));
            const groupButton = (
              <button
                className="groupSelect"
                aria-pressed={marked}
                onClick={() => selection.group(entries)}
              >
                <CheckCheck />
                {marked
                  ? "Deselect"
                  : trash || filter === "Similar"
                    ? "Select group"
                    : "Select day"}
              </button>
            );
            return (
              <section
                key={key}
                className="photoGroup"
                style={book ? tint(book.cloth) : undefined}
              >
                {book ? (
                  <header className="trashOrigin">
                    <Link href={detail(book.id)} title="Open original album">
                      <span className="editBook">
                        <Book
                          a={book}
                          item={
                            entries.find((m) => m.id === book.cover) ??
                            coverItem(book, media) ??
                            entries[0]
                          }
                        />
                      </span>
                      <div>
                        <h3>
                          {book.name}
                          <ArrowUpRight />
                        </h3>
                        <small>
                          {fileCount(entries)} · {fileSize(entries)}
                        </small>
                      </div>
                    </Link>
                    <div>
                      {groupButton}
                      <button
                        className="recoverGroup"
                        onClick={async () => {
                          try {
                            await restore(entries);
                          } catch {
                            notify("Could not restore these files.");
                          }
                        }}
                      >
                        <RotateCcw />
                        Restore {filtered ? "results" : "group"}
                      </button>
                    </div>
                  </header>
                ) : filter === "Similar" ? (
                  <header className="dateGroup">
                    <h2>
                      {entries.every((m) => m.digest === entries[0].digest)
                        ? "Exact copies"
                        : "Similar shots"}{" "}
                      · {key}
                    </h2>
                    {groupButton}
                  </header>
                ) : group ? (
                  <header className="dateGroup">
                    <h2>{key}</h2>
                    {groupButton}
                  </header>
                ) : null}
                <Tiles
                  items={entries}
                  featured={!!album && !filtered && !dense}
                >
                  {(m) => {
                    const checked = picked.has(m.id),
                      label = m.alt || m.name;
                    return (
                      <div
                        className={"tile" + (checked ? " marked" : "")}
                        key={m.id}
                        data-pick={m.id}
                      >
                        <button
                          className="mediaBtn"
                          aria-label={(active ? "Select " : "Open ") + label}
                          aria-pressed={active ? checked : undefined}
                          onClick={(e) => {
                            if (
                              !previewOnly &&
                              (active || e.ctrlKey || e.metaKey || e.shiftKey)
                            )
                              selection.toggle(m, e);
                            else show(m, false, e.currentTarget);
                          }}
                        >
                          <Thumb m={m} />
                        </button>
                        {!previewOnly && (
                          <button
                            className="pickDot"
                            title={checked ? "Deselect" : "Select"}
                            aria-label={
                              (checked ? "Deselect file " : "Select file ") +
                              label
                            }
                            aria-pressed={checked}
                            tabIndex={active ? -1 : 0}
                            onClick={(e) => selection.toggle(m, e)}
                          >
                            <i>
                              <Check />
                            </i>
                          </button>
                        )}
                        {!active && !readOnly && !trash && (
                          <button
                            aria-pressed={!!m.favorite}
                            className="icon fav"
                            onClick={() => like(m)}
                            aria-label={
                              m.favorite ? "Remove favorite" : "Add favorite"
                            }
                          >
                            <Heart
                              fill={m.favorite ? "currentColor" : "none"}
                            />
                          </button>
                        )}
                        {!active && trash && (
                          <button
                            className="icon putBack"
                            aria-label={"Restore " + label}
                            title={"Restore to " + book?.name}
                            onClick={async () => {
                              try {
                                await restore([m]);
                              } catch {
                                notify("Could not restore this file.");
                              }
                            }}
                          >
                            <RotateCcw />
                          </button>
                        )}
                        {!previewOnly && (!active || trash) && (
                          <button
                            className="byline"
                            disabled={active}
                            onClick={() => from(m.by)}
                          >
                            <span className="sr-only">Show files by </span>
                            <Avatar name={m.by} />
                            <span>
                              {m.by}
                              {trash ? " " : null}
                              {trash && (
                                <small>Deleted {dateLabel(m.trashedAt!)}</small>
                              )}
                            </span>
                          </button>
                        )}
                      </div>
                    );
                  }}
                </Tiles>
              </section>
            );
          })}
          {!list.length && (
            <Empty
              title="No matches"
              desc={
                filter === "Similar"
                  ? "No similar shots found in these results. Clear filters to see everything."
                  : "Try another name or change the filter."
              }
              icon={<Search />}
            >
              <button className="pill outline" onClick={reset}>
                Reset filters
              </button>
            </Empty>
          )}
          {id && list.length > 0 && (
            <Viewer
              key={id}
              id={id}
              items={list}
              origin={origin.current}
              close={() => open("")}
              slideshow={slide}
              album={!readOnly ? album : undefined}
              canEdit={!readOnly && !trash}
              byPerson={from}
            />
          )}
          {active && !!list.length && (
            <PickBar
              name={name}
              chosen={selected}
              list={list}
              readOnly={readOnly}
              trash={trash}
              all={() => selection.group(list)}
              close={clear}
              review={() => inspect("review")}
              remove={() => requestDelete(selected)}
            />
          )}
          {review && !!selected.length && (
            <Review
              items={selected}
              albums={books}
              confirm={review === "confirm"}
              trash={trash}
              close={() => inspect(null)}
              done={() => {
                clear();
                inspect(null);
              }}
              unpick={(m) => selection.group([m])}
            />
          )}
        </>
      )}
    </div>
  );
}
