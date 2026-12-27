"use client";
import { cloud } from "./data";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  Crown,
  Minus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { type Album, type Media } from "./model";
import { setGuestUploads } from "./store";
import { Dialog } from "./ui";
import { Thumb } from "./media";
import { Book, coverItem, Roll, tint } from "./print";
import { DownloadFiles, fileCount, fileSize, Review } from "./pick-tools";

function source(m: Media) {
  return m.source === "guest"
    ? "Guest link"
    : m.source === "library"
      ? "Library"
      : "Earlier upload";
}

export function ManageUploads({
  album,
  items,
  trashed,
  close,
}: {
  album: Album;
  items: Media[];
  trashed: number;
  close: () => void;
}) {
  const [picked, setPicked] = useState(new Set<string>()),
    [expanded, expand] = useState(""),
    [query, search] = useState(""),
    [confirm, ask] = useState(false),
    [saving, save] = useState(false),
    [error, report] = useState("");
  const groups = useMemo(() => {
    const rows = new Map<string, Media[]>();
    for (const m of items) {
      if (m.url || m.album !== album.id) continue;
      const key = source(m) + "/" + m.by;
      if (!rows.has(key)) rows.set(key, []);
      rows.get(key)!.push(m);
    }
    return Array.from(rows);
  }, [items, album.id]);
  const shown = groups.filter(([, row]) =>
    row[0].by.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const files = shown.flatMap(([, row]) => row);
  const selected = files.filter((m) => picked.has(m.id));
  useEffect(() => {
    if (!selected.length) ask(false);
  }, [selected.length]);
  useEffect(() => {
    if (groups.length <= 4) search("");
  }, [groups.length]);
  const paused = !!album.uploadsPaused;
  const reduce = useReducedMotion();
  function toggle(list: Media[]) {
    const next = new Set(picked);
    const all = list.every((m) => next.has(m.id));
    for (const m of list) all ? next.delete(m.id) : next.add(m.id);
    setPicked(next);
  }
  async function changeGuestAccess() {
    save(true);
    report("");
    try {
      await setGuestUploads(album.id, paused);
    } catch {
      report("Couldn’t change guest uploads. Try again.");
    } finally {
      save(false);
    }
  }
  return (
    <>
      <Dialog
        type="ownerSheet"
        title="Manage uploads"
        style={tint(album.cloth)}
        close={close}
        busy={saving}
        artwork={
          <div className="ownerBook">
            <span className="ownerLabel">
              <Crown /> Album owner
            </span>
            <div className="optionBook">
              <Book a={album} item={coverItem(album, items)} />
            </div>
            <div className="ownerAlbum">
              <strong>{album.name}</strong>
              <span>
                {fileCount(items)} · {fileSize(items)}
              </span>
              {!!trashed && (
                <Link
                  href={
                    "/library/?view=trash&from=" + encodeURIComponent(album.id)
                  }
                >
                  {trashed} in Trash <ArrowUpRight />
                </Link>
              )}
            </div>
          </div>
        }
      >
        <button
          className="allowGuests"
          role="switch"
          aria-label="Guest uploads"
          aria-checked={!paused}
          disabled={saving}
          onClick={changeGuestAccess}
        >
          <span>
            Guest uploads
            <small aria-live="polite">
              {cloud
                ? paused
                  ? "Paused for everyone"
                  : "Open to guests with the link"
                : paused
                  ? "Paused in this browser"
                  : "Open in this browser"}
            </small>
          </span>
          <i aria-hidden="true" />
        </button>
        {error && <p role="alert">{error}</p>}
        {groups.length > 4 && (
          <div className="search personSearch">
            <Search />
            <input
              aria-label="Find a contributor"
              placeholder="Find a contributor"
              value={query}
              onChange={(e) => {
                search(e.target.value);
                setPicked(new Set());
              }}
            />
            {query && (
              <button
                aria-label="Clear name"
                onClick={() => {
                  search("");
                  setPicked(new Set());
                }}
              >
                <X />
              </button>
            )}
          </div>
        )}
        <div className="ownerCaption">
          <h3>Uploads by name</h3>
          {!!files.length && (
            <button onClick={() => toggle(files)}>
              {selected.length === files.length
                ? "Clear"
                : query
                  ? "Select results"
                  : "Select all"}
            </button>
          )}
        </div>
        <div className="ownerRows">
          {!shown.length && (
            <p>
              {groups.length
                ? "No matching names."
                : "Photos and videos will appear here when you or a guest add them."}
            </p>
          )}
          {shown.map(([key, row]) => {
            const first = row[0],
              label = first.by + " · " + source(first);
            const open = expanded === key;
            const count = row.filter((m) => picked.has(m.id)).length;
            const all = row.length === count;
            return (
              <section key={key}>
                <div className="ownerRow">
                  <button
                    aria-label={"Show uploads by " + label}
                    aria-expanded={open}
                    onClick={() => expand(open ? "" : key)}
                  >
                    <span className="miniProof" aria-hidden="true">
                      {row.slice(0, 3).map((m) => (
                        <i key={m.id}>
                          <Thumb m={m} />
                        </i>
                      ))}
                    </span>
                    <span className="ownerName">
                      <b title={first.by}>{first.by}</b>
                      <small>
                        {source(first)} · {fileCount(row)}
                      </small>
                    </span>
                    <ChevronDown />
                  </button>
                  <button
                    role="checkbox"
                    aria-label={"Select uploads by " + label}
                    aria-checked={all || (count ? "mixed" : false)}
                    onClick={() => toggle(row)}
                  >
                    <i>{all ? <Check /> : count ? <Minus /> : null}</i>
                  </button>
                </div>
                <AnimatePresence initial={false}>
                  {open && (
                    <motion.div
                      key={key}
                      style={{ overflow: "hidden" }}
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{
                        duration: reduce ? 0 : 0.27,
                        ease: [0.22, 0.7, 0.24, 1],
                      }}
                    >
                      <div className="ownerFiles">
                        {row.map((m) => (
                          <button
                            key={m.id}
                            aria-label={"Select " + m.name}
                            aria-pressed={picked.has(m.id)}
                            title={m.name}
                            onClick={() => toggle([m])}
                          >
                            <Thumb m={m} />
                            <i>{picked.has(m.id) && <Check />}</i>
                          </button>
                        ))}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </section>
            );
          })}
        </div>
        <div className="ownerActions">
          <span aria-live="polite">{selected.length} selected</span>
          <DownloadFiles selected items={selected} name={album.name} />
          <button
            className="sheetAction"
            disabled={!selected.length}
            onClick={() => ask(true)}
          >
            <Trash2 />
            <Roll text="Move to Trash" />
          </button>
        </div>
      </Dialog>
      {confirm && selected.length > 0 && (
        <Review
          items={selected}
          albums={new Map([[album.id, album]])}
          confirm
          trash={false}
          close={() => ask(false)}
          done={close}
          unpick={(m) => toggle([m])}
        />
      )}
    </>
  );
}
