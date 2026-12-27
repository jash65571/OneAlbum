"use client";
import { motion } from "motion/react";
import { useMemo, useState } from "react";
import {
  ArrowUpRight,
  Check,
  Download,
  Heart,
  RotateCcw,
  Trash2,
  X,
  Search,
  Users,
  CheckCheck,
} from "lucide-react";
import { type Media, type Album, bytes } from "./model";
import {
  notify,
  archive,
  download,
  original,
  favorites,
  restore,
  purge,
  deleteFiles,
} from "./store";
import { Thumb } from "./media";
import { Dialog } from "./ui";
import { initials } from "./circle";
import { Book, tint, Roll } from "./print";

export const fileCount = (list: Media[]) =>
  list.length + (list.length === 1 ? " file" : " files");
export const fileSize = (list: Media[]) =>
  bytes(list.reduce((n, m) => n + m.size, 0));
export function Avatar({ name }: { name: string }) {
  const color = Array.from(name).reduce(
    (n, c) => (n * 31 + c.codePointAt(0)!) % 6,
    0,
  );
  return (
    <span
      style={tint(color)}
      className="personMark"
      data-initials={initials(name)}
      aria-hidden="true"
    />
  );
}
function Prints({
  items,
  label,
  count,
  active,
}: {
  items: Media[];
  label: string;
  count: number;
  active: boolean;
}) {
  return (
    <>
      <span className="printStack" aria-hidden="true">
        {items
          .slice(0, 3)
          .reverse()
          .map((m) => (
            <i key={m.id}>
              <Thumb m={m} />
            </i>
          ))}
        {active && (
          <motion.b
            initial={{ scale: 0.4, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: "spring", damping: 30, stiffness: 360 }}
          >
            <Check />
          </motion.b>
        )}
      </span>
      <span className="printName">
        <span>{label}</span>
        <small>{count}</small>
      </span>
    </>
  );
}
export function People({
  items,
  people,
  chosen,
  choose,
}: {
  people: Map<string, number>;
  items: Media[];
  chosen: string[];
  choose: (names: string[]) => void;
}) {
  const [open, show] = useState(false),
    [query, search] = useState("");
  const names = Array.from(people.keys());
  const proofs = useMemo(() => {
    const map = new Map<string, Media[]>();
    for (const item of items) {
      if (!map.has(item.by)) map.set(item.by, []);
      const row = map.get(item.by)!;
      if (row.length < 3) row.push(item);
    }
    return map;
  }, [items]);
  function toggle(name: string) {
    choose(
      chosen.includes(name)
        ? chosen.filter((n) => n !== name)
        : [...chosen, name],
    );
  }
  function item(name: string) {
    const active = chosen.includes(name);
    return (
      <button
        key={name}
        title={name}
        className="personToggle"
        aria-pressed={active}
        onClick={() => toggle(name)}
      >
        <Avatar name={name} />
        <span>
          {name}
          <small>
            {people.get(name)} {people.get(name) === 1 ? "file" : "files"}
          </small>
        </span>
        <span className="miniProof" aria-hidden="true">
          {proofs.get(name)?.map((m) => (
            <i key={m.id}>
              <Thumb m={m} />
            </i>
          ))}
        </span>
        <i className="personCheck">{active && <Check />}</i>
      </button>
    );
  }
  const matching = names.filter((n) =>
    n.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const ordered = [...chosen, ...names.filter((n) => !chosen.includes(n))];
  const visible = names.length > 3 ? ordered.slice(0, 2) : names;
  return (
    <div
      className="peopleFilter"
      role="group"
      aria-label="Filter by contributor"
    >
      <button
        className="anyPerson"
        aria-pressed={!chosen.length}
        onClick={() => choose([])}
      >
        <Prints
          items={items}
          active={!chosen.length}
          label="Everyone"
          count={items.length}
        />
      </button>
      {visible.map((n) => (
        <button
          key={n}
          title={n}
          className="personToggle"
          aria-pressed={chosen.includes(n)}
          onClick={() => toggle(n)}
        >
          <Prints
            items={proofs.get(n) ?? []}
            active={chosen.includes(n)}
            label={n}
            count={people.get(n)!}
          />
        </button>
      ))}
      {names.length > 3 && (
        <button
          className="morePeople"
          onClick={() => {
            search("");
            show(true);
          }}
          aria-label={
            "All contributors. " +
            (chosen.length > 2 ? chosen.length + " picked" : "More") +
            " +" +
            (names.length - 2)
          }
          aria-description={chosen.length + " selected out of " + names.length}
        >
          <i>
            <Users />
          </i>
          <span className="printName">
            <span>
              {chosen.length > 2 ? chosen.length + " picked" : "More"}
            </span>
            <small>+{names.length - 2}</small>
          </span>
        </button>
      )}
      {open && (
        <Dialog
          title="Contributors"
          type="peopleSheet"
          close={() => show(false)}
        >
          <div className="search personSearch">
            <Search />
            <input
              aria-label="Find a contributor"
              placeholder="Search names"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </div>
          <div className="nameList">
            {matching.map(item)}
            {!matching.length && <p>No matching names</p>}
          </div>
          <div className="sheetActions">
            <button className="quietAction" onClick={() => choose([])}>
              Everyone
            </button>
            <button className="sheetAction" data-dismiss-sheet>
              Done{chosen.length ? " · " + chosen.length : ""}
              <Check />
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}

export function DownloadFiles({
  items,
  name,
  selected = false,
  filtered = false,
}: {
  items: Media[];
  name: string;
  selected?: boolean;
  filtered?: boolean;
}) {
  const [n, set] = useState(-1);
  const title = selected
    ? "Download selected"
    : filtered
      ? "Download results"
      : "Download all";
  return (
    <button
      className="savePicks"
      aria-label={title}
      title={title}
      disabled={n >= 0 || !items.length}
      onClick={async () => {
        set(0);
        try {
          if (selected && items.length === 1)
            download(await original(items[0]), items[0].name);
          else await archive(items, name, set);
          notify("Download ready");
        } catch {
          notify("Download failed. Try a smaller selection.");
        } finally {
          set(-1);
        }
      }}
    >
      {n < 0 ? (
        <>
          <Download />
          <span>Download</span>
        </>
      ) : (
        <b>
          {n}/{items.length}
        </b>
      )}
    </button>
  );
}

export function PickBar({
  name,
  chosen,
  list,
  readOnly,
  trash,
  all,
  close,
  review,
  remove,
}: {
  name: string;
  chosen: Media[];
  list: Media[];
  readOnly: boolean;
  trash: boolean;
  all: () => void;
  close: () => void;
  review: () => void;
  remove: () => void;
}) {
  const [busy, run] = useState(false);
  const liked = chosen.every((m) => m.favorite),
    count = chosen.length;
  const local = chosen.filter((m) => !m.url);
  const heart = liked ? "Remove from favorites" : "Favorite selected";
  const del = trash ? "Delete forever" : "Move to Trash";
  return (
    <div className="floatPicks">
      <div className="pickBar" role="group" aria-label="Selection actions">
        <button
          title="Review selection"
          aria-label="Review selection"
          className="pickSummary"
          onClick={review}
          disabled={!count}
        >
          {!!count && (
            <span className="pickFan" aria-hidden="true">
              {chosen
                .slice(0, 3)
                .reverse()
                .map((m) => (
                  <i key={m.id}>
                    <Thumb m={m} />
                  </i>
                ))}
            </span>
          )}
          <span aria-live="polite">
            <b>{count} selected</b>
            <small>
              {!count
                ? "Tap or drag across photos"
                : local.length === count
                  ? fileSize(chosen)
                  : "Review"}
              {count > 0 && <ArrowUpRight />}
            </small>
          </span>
        </button>
        <button
          className="pickAll"
          onClick={all}
          aria-label={count === list.length ? "Deselect all" : "Select all"}
          title={
            count === list.length ? "Deselect all" : "Select all (Ctrl / ⌘ A)"
          }
        >
          <CheckCheck />
          <span>
            {count === list.length ? "Clear" : count ? "All" : "Select all"}
          </span>
        </button>
        {!!count && (
          <div className="batchActions">
            {!readOnly && (
              <button
                disabled={busy}
                aria-label={trash ? "Restore selected" : heart}
                title={trash ? "Restore selected" : heart}
                onClick={async () => {
                  run(true);
                  try {
                    if (trash) await restore(chosen);
                    else {
                      await favorites(chosen, !liked);
                      notify(
                        liked ? "Removed from favorites" : "Added to favorites",
                      );
                    }
                    close();
                  } catch {
                    notify("Could not update these files. Please try again.");
                  } finally {
                    run(false);
                  }
                }}
              >
                {trash ? (
                  <RotateCcw />
                ) : (
                  <Heart fill={liked ? "currentColor" : "none"} />
                )}
                <span>
                  {trash ? "Restore" : liked ? "Unfavorite" : "Favorite"}
                </span>
              </button>
            )}
            <DownloadFiles selected items={chosen} name={name} />
            {!readOnly && !!local.length && (
              <button
                className="batchDelete"
                aria-label={del}
                title={del}
                onClick={remove}
              >
                <Trash2 />
                <span>{trash ? "Delete forever" : "Trash"}</span>
              </button>
            )}
          </div>
        )}
        <button
          className="endPicks"
          title="Exit selection (Esc)"
          aria-label="Exit selection"
          onClick={close}
        >
          <X />
        </button>
      </div>
    </div>
  );
}

export function Review({
  items,
  albums,
  trash,
  confirm,
  close,
  done,
  unpick,
}: {
  items: Media[];
  albums: Map<string, Album>;
  trash: boolean;
  confirm: boolean;
  close: () => void;
  done: () => void;
  unpick: (m: Media) => void;
}) {
  const [busy, run] = useState(false),
    [err, report] = useState("");
  const local = items.filter((m) => !m.url);
  const files = confirm ? local : items;
  const names = new Set(files.map((m) => m.by));
  const action = trash ? "Delete forever" : "Move to Trash";
  const groups = new Map<string, Media[]>();
  for (const m of files) {
    if (!groups.has(m.album)) groups.set(m.album, []);
    groups.get(m.album)!.push(m);
  }
  return (
    <Dialog
      type="reviewPicks"
      style={tint(groups.size === 1 ? albums.get(files[0]?.album)?.cloth : 0)}
      title={
        confirm
          ? trash
            ? "Delete forever?"
            : "Move to Trash?"
          : "Your selection"
      }
      close={close}
      busy={busy}
    >
      <p>
        {fileCount(files)}
        {confirm && names.size === 1 && " from " + files[0].by}
        {local.length === files.length ? " · " + fileSize(files) : ""}
        {confirm
          ? trash
            ? ". This will permanently delete the selected originals from your library."
            : ". You can restore " +
              (files.length === 1 ? "this file" : "these files") +
              " to " +
              (groups.size === 1 ? "this album" : "their albums") +
              " from Trash."
          : " · Tap a file to deselect it."}
      </p>
      {!confirm && !trash && local.length !== items.length && (
        <p>Built-in sample photos can’t be deleted.</p>
      )}
      {confirm && local.length !== items.length && (
        <p>Built-in sample photos will stay in place.</p>
      )}
      <div className="reviewGrid">
        {Array.from(groups, ([id, set]) => (
          <section key={id}>
            <h3>
              {albums.get(id) && (
                <span className="proofBook" aria-hidden="true">
                  <Book a={albums.get(id)!} item={set[0]} />
                </span>
              )}{" "}
              <span>{albums.get(id)?.name}</span>
              <small>{set.length}</small>
            </h3>
            <div>
              {set.map((m) => (
                <button
                  key={m.id}
                  title={m.by + " · " + m.name}
                  disabled={busy}
                  aria-label={"Deselect " + (m.alt || m.name)}
                  onClick={() => {
                    unpick(m);
                    if (files.length === 1) close();
                  }}
                >
                  <Thumb m={m} />
                  <X />
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
      {err && <p role="alert">{err}</p>}
      <div className="sheetActions">
        {confirm ? (
          <>
            <button className="quietAction" disabled={busy} data-dismiss-sheet>
              Cancel
            </button>
            <button
              className={trash ? "sheetAction permanent" : "sheetAction"}
              disabled={busy || !files.length}
              onClick={async () => {
                run(true);
                try {
                  if (trash) await purge(files);
                  else await deleteFiles(files);
                  done();
                } catch {
                  report(
                    "This selection changed or storage is unavailable. Check your library and try again.",
                  );
                  run(false);
                }
              }}
            >
              <Trash2 />
              <Roll text={busy ? "Working…" : action} />
            </button>
          </>
        ) : (
          <button className="sheetAction" data-dismiss-sheet>
            Done
            <Check />
          </button>
        )}
      </div>
    </Dialog>
  );
}
