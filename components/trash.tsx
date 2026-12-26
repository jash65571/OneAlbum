"use client";
import { useState } from "react";
import Link from "next/link";
import { detail } from "./data";
import { RotateCcw, Trash2, ChevronDown, Search } from "lucide-react";
import { demos, type Album, type Media } from "./model";
import { useStore, purge, restore, notify } from "./store";
import { Book, coverItem } from "./print";
import { Confirm, Empty, Thumb } from "./media";
import { Gallery, dateLabel } from "./gallery";
import { fileSize, fileCount } from "./pick-tools";

function RemovedBook({
  album,
  items,
  erase,
}: {
  album: Album;
  items: Media[];
  erase: () => void;
}) {
  const [open, expand] = useState(false);
  const prior = items.filter((m) => m.trashedAt);
  const contents = items.filter((m) => !m.trashedAt);
  return (
    <section className="removedBook">
      <header className="trashOrigin">
        <button aria-expanded={open} onClick={() => expand(!open)}>
          <span className="editBook">
            <Book a={album} item={coverItem(album, contents)} />
          </span>
          <div>
            <h3>
              {album.name} <ChevronDown />
            </h3>
            <small>
              Deleted {dateLabel(album.trashedAt!)} · {fileCount(items)} ·{" "}
              {fileSize(items)}
            </small>
          </div>
        </button>
        <div>
          <button className="purgeBook" onClick={erase}>
            <Trash2 />
            Delete forever
          </button>
          <button
            className="recoverGroup"
            onClick={async () => {
              try {
                await restore([], [album]);
              } catch {
                notify("Could not restore the album.");
              }
            }}
          >
            <RotateCcw />
            Restore album
          </button>
        </div>
      </header>
      {open && (
        <div className="removedContents">
          <p>
            {contents.length
              ? fileCount(contents) + " will return with this album."
              : "This album was empty."}
            {!!prior.length &&
              " " + fileCount(prior) + " deleted earlier will stay in Trash."}
          </p>
          <div>
            {items.map((m) => (
              <figure key={m.id}>
                <div>
                  <Thumb m={m} />
                </div>
                <figcaption>
                  {m.by} {m.trashedAt ? " · Already in Trash" : ""}
                </figcaption>
              </figure>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
export function Trash({ from }: { from: string | null }) {
  const state = useStore();
  const source = [...state.albums, ...demos].find((a) => a.id === from);
  const trash = source
    ? state.trash.filter((m) => m.album === source.id)
    : state.trash;
  const removedAlbums = source ? [] : state.removedAlbums;
  const [deleting, ask] = useState<{
    books: Album[];
    files: Media[];
    all: boolean;
    count: number;
  } | null>(null);
  const [query, search] = useState("");
  const removed = new Map(removedAlbums.map((a) => [a.id, [] as Media[]]));
  const single = trash.filter((m) => {
    const group = removed.get(m.album);
    if (group) group.push(m);
    return !group;
  });
  const matches = removedAlbums.filter((a) =>
    [a.name, ...removed.get(a.id)!.flatMap((m) => [m.by, m.name])].some((v) =>
      v.toLowerCase().includes(query.toLowerCase().trim()),
    ),
  );
  const hasItems = trash.length > 0 || removedAlbums.length > 0;
  return (
    <div className="trashPage">
      <div className="studioHeading row between">
        <div>
          <h1>
            <span>Trash</span>
          </h1>
          {hasItems && (
            <div className="meta">
              {fileSize(trash)} on this device · Kept until you restore or
              delete forever
            </div>
          )}
        </div>
        {source ? (
          <Link href="/library/?view=trash" className="pill outline">
            View all Trash
          </Link>
        ) : (
          hasItems && (
            <button
              className="pill outline danger"
              onClick={() =>
                ask({
                  books: removedAlbums,
                  files: single,
                  all: true,
                  count: trash.length,
                })
              }
            >
              <Trash2 />
              Empty Trash
            </button>
          )
        )}
      </div>
      {!hasItems && (
        <Empty
          title={
            source ? "No deleted files from " + source.name : "Trash is empty"
          }
          desc={
            source
              ? "Your other albums have their own groups in Trash."
              : "Deleted albums and files will appear here, grouped by their original album."
          }
          icon={<Trash2 />}
        >
          {source ? (
            <Link className="pill solid" href={detail(source.id)}>
              Back to album
            </Link>
          ) : (
            <Link className="pill outline" href="/library/">
              Back to my albums
            </Link>
          )}
        </Empty>
      )}
      {!!removedAlbums.length && (
        <>
          <div className="trashedHeading">
            <h2>
              Deleted albums <small>{removedAlbums.length}</small>
            </h2>
            <div className="search">
              <Search />
              <input
                value={query}
                onChange={(e) => search(e.target.value)}
                aria-label="Search deleted albums"
                placeholder="Album, file or contributor"
              />
            </div>
          </div>
          {matches.map((a) => (
            <RemovedBook
              key={a.id}
              album={a}
              items={removed.get(a.id)!}
              erase={() =>
                ask({
                  books: [a],
                  files: [],
                  all: false,
                  count: removed.get(a.id)!.length,
                })
              }
            />
          ))}
          {!matches.length && <p>No matching albums</p>}
          {!!single.length && (
            <div className="trashedHeading">
              <h2>
                Deleted files <small>{single.length}</small>
              </h2>
            </div>
          )}
        </>
      )}
      {!!single.length && <Gallery items={single} trash />}
      {deleting && (
        <Confirm
          title={deleting.all ? "Empty Trash?" : "Delete album forever?"}
          cloth={deleting.all ? 1 : deleting.books[0].cloth}
          art={
            deleting.all ? undefined : (
              <div className="optionBook">
                <Book
                  a={deleting.books[0]}
                  item={coverItem(deleting.books[0], trash)}
                />
              </div>
            )
          }
          body={
            (deleting.all
              ? "Everything in Trash, including " +
                (deleting.books.length
                  ? deleting.books.length +
                    " deleted album" +
                    (deleting.books.length === 1 ? "" : "s") +
                    " and "
                  : "") +
                deleting.count +
                " file" +
                (deleting.count === 1 ? "" : "s")
              : "“" +
                deleting.books[0].name +
                "” and all " +
                deleting.count +
                " files, including previous deletions") +
            ", will be permanently removed from this browser. This can’t be undone."
          }
          action="Delete forever"
          close={() => ask(null)}
          yes={async () => {
            await purge(deleting.files, deleting.books);
            ask(null);
          }}
        />
      )}
    </div>
  );
}
