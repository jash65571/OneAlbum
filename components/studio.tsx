"use client";
import { cloud } from "./data";
import { SignIn } from "./account";
import { refresh } from "./store";
import { memo, useState, useEffect } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";
import { motion, MotionConfig } from "motion/react";
import {
  Search,
  Heart,
  Images,
  ImagePlus,
  CalendarDays,
  Users,
  PanelLeft,
  Settings,
  Plus,
  ArrowLeft,
  ArrowRight,
  Share2,
  Upload,
  Trash2,
  Pencil,
  HelpCircle,
  Ellipsis,
  BookOpen,
  X,
  Compass,
  Crown,
  Menu,
  ArrowUpRight,
} from "lucide-react";
import { detail, fmt } from "./data";
import {
  type Circle,
  type Album,
  type Media,
  demos,
  examples,
  types,
} from "./model";
import { useStore, removeCircle, trashAlbum, modal } from "./store";
import { Logo, ThemeButton, Dialog, AlbumForm } from "./ui";
import { Trash } from "./trash";
import { Gallery } from "./gallery";
import { ManageUploads } from "./manage-uploads";
import { Empty, Confirm, UploadForm } from "./media";
import { Share } from "./share";
const tabs = [
  ["albums", "My albums", Images],
  ["timeline", "Timeline", CalendarDays],
  ["favorites", "Favorites", Heart],
  ["circles", "Circles", Users],
  ["samples", "Sample albums", Compass],
  ["trash", "Trash", Trash2],
] as const;
const url = (key: string) =>
  key === "albums" ? "/library/" : "/library/?view=" + key;
import { CircleList, CircleForm, Orbit } from "./circle";
import { Portrait, Preferences } from "./preferences";
import { Book, Roll, coverItem, tint } from "./print";
function SampleFan() {
  return (
    <div className="fan" aria-hidden="true">
      {demos.slice(0, 3).map((a) => (
        <span key={a.id}>
          <Book a={a} item={coverItem(a, examples)} />
        </span>
      ))}
    </div>
  );
}
function Tour({ close }: { close: () => void }) {
  const [step, set] = useState(0);
  const cards = [
    {
      title: "Start with an album",
      color: 3,
      description:
        "Choose New album to name your book, pick a cover and add photos or videos from your device.",
      art: <SampleFan />,
    },
    {
      title: "Keep a group together",
      color: 4,
      description:
        "Use Circles to keep family albums, shared trips or a recurring event together in one place.",
      art: <Orbit color={4} />,
    },
    {
      title: "Jump anywhere",
      color: 0,
      description:
        "Use Search to open an album, find a circle or change settings. Press Ctrl K or ⌘ K to bring it up from your keyboard.",
      art: (
        <div className="guideSearch">
          <Search />
          <span>Search</span>
          <kbd>⌘ K</kbd>
        </div>
      ),
    },
  ];
  const card = cards[step];
  return (
    <Dialog
      title={card.title}
      close={close}
      type="guideSheet"
      style={tint(card.color)}
      artwork={
        <div key={step} className="guideExample" aria-hidden="true">
          {card.art}
        </div>
      }
    >
      <div className="guideSteps" aria-label={"Step " + (step + 1) + " of 3"}>
        {cards.map((c, i) => (
          <button
            key={i}
            onClick={() => set(i)}
            aria-label={"Step " + (i + 1)}
            aria-pressed={step === i}
          />
        ))}
      </div>
      <p key={step}>{card.description}</p>
      <div className="sheetActions">
        {step > 0 ? (
          <button className="quietAction" onClick={() => set(step - 1)}>
            <ArrowLeft />
            Back
          </button>
        ) : (
          <button className="quietAction" data-dismiss-sheet>
            Skip tour
          </button>
        )}
        <button
          className="sheetAction"
          data-dismiss-sheet={step === 2 ? "" : undefined}
          onClick={step === 2 ? undefined : () => set(step + 1)}
        >
          <Roll text={step === 2 ? "Finish" : "Next"} />
          <ArrowRight />
        </button>
      </div>
    </Dialog>
  );
}
function AlbumGrid({ albums, media }: { albums: Album[]; media: Media[] }) {
  return (
    <div className="albumGrid">
      {albums.map((a) => {
        const set = media.filter((m) => m.album === a.id),
          held = set.filter((m) => m.held).length,
          cover = coverItem(a, set);
        return (
          <Link key={a.id} href={detail(a.id)} className="albumCard">
            <motion.div layoutId={"cover-" + a.id} className="displayBook">
              <Book a={a} item={cover} />
            </motion.div>
            <div className="bookLabel">
              <span>
                {set.length} {set.length === 1 ? "file" : "files"}
                {held > 0 && " · " + held + " awaiting review"}
                {a.sample &&
                  set.some((m) => m.type.startsWith("video/")) &&
                  " · Includes videos"}
              </span>
              <ArrowUpRight />
            </div>
          </Link>
        );
      })}
    </div>
  );
}
const Collection = memo(function Collection({
  a,
  media,
}: {
  a: Album;
  media: Media[];
}) {
  const [pop, show] = useState(""),
    [initial, files] = useState<File[]>([]),
    router = useRouter();
  const close = () => {
    show("");
    files([]);
  };
  const useProfile = useStore((s) => s.profile);
  const trashed = useStore(
    (s) => s.trash.filter((m) => m.album === a.id).length,
  );
  const items = media
    .filter((m) => m.album === a.id)
    .sort((x, y) => Number(y.id === a.cover) - Number(x.id === a.cover));
  const held = items.filter((m) => m.held).length;
  return (
    <section
      className="collection"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        if (!pop && e.dataTransfer.files.length) {
          files(Array.from(e.dataTransfer.files));
          show("add");
        }
      }}
    >
      <div className="albumTrail">
        <Link className="back row" href={url(a.sample ? "samples" : "albums")}>
          <ArrowLeft />
          {a.sample ? "Sample albums" : "My albums"}
        </Link>
        {!a.sample && (
          <button
            className="ownerLink"
            aria-haspopup="dialog"
            style={tint(a.cloth)}
            onClick={() => show("manage")}
          >
            <Crown />
            <Roll text="Manage uploads" />
            {held > 0 && (
              <span
                className="pendingCount"
                title={held + " awaiting review"}
                aria-hidden="true"
              >
                {held}
              </span>
            )}
            <ArrowUpRight />
          </button>
        )}
      </div>
      <div className="studioHeading row between">
        <div>
          <div className="row albumHeading">
            <motion.div className="editBook" layoutId={"cover-" + a.id}>
              {a.sample ? (
                <Book a={a} item={coverItem(a, items)} />
              ) : (
                <button
                  aria-label="Edit cover"
                  aria-description={a.name}
                  onClick={() => show("edit")}
                >
                  <Book decorative a={a} item={coverItem(a, items)} />
                </button>
              )}
            </motion.div>
            <h1>{a.name}</h1>
          </div>
          <div className="meta">
            {a.sample ? "Sample · " : ""}
            {a.type} · {fmt(a.date)}
            {a.place && " · " + a.place}
            {!!trashed && (
              <>
                {" "}
                ·{" "}
                <Link
                  className="albumTrashLink"
                  href={"/library/?view=trash&from=" + encodeURIComponent(a.id)}
                >
                  {trashed} in Trash <ArrowUpRight />
                </Link>
              </>
            )}
          </div>
        </div>
        <div className="row flex-wrap">
          <button className="pill solid" onClick={() => show("add")}>
            <Plus />
            Add files
          </button>
          <button className="pill outline" onClick={() => show("share")}>
            <Share2 />
            Share
          </button>
          {!a.sample && (
            <button
              className="icon ghost"
              title="Album options"
              aria-label="Album options"
              onClick={() => show("options")}
            >
              <Ellipsis />
            </button>
          )}
        </div>
      </div>
      {items.length ? (
        <Gallery album={a} items={items} />
      ) : (
        <Empty
          title="Add the first photo"
          desc={
            cloud
              ? "Choose photos and videos or drop them here. Share an invitation to collect more."
              : "Choose photos and videos or drop them here. Your originals stay in this browser."
          }
          icon={<Upload />}
        >
          <button className="pill outline" onClick={() => show("add")}>
            Choose files
          </button>
        </Empty>
      )}
      {pop === "add" && cloud && !useProfile ? (
        <SignIn close={close} />
      ) : (
        pop === "add" && (
          <UploadForm album={a} close={close} initial={initial} />
        )
      )}
      {pop === "edit" && <AlbumForm album={a} close={close} />}
      {pop === "share" && <Share a={a} items={items} close={close} />}
      {pop === "manage" && !a.sample && (
        <ManageUploads
          album={a}
          items={items}
          trashed={trashed}
          close={close}
        />
      )}
      {pop === "options" && (
        <Dialog
          title="Album options"
          close={close}
          type="optionsSheet"
          style={tint(a.cloth)}
          artwork={
            <div className="optionBook">
              <Book a={a} item={coverItem(a, items)} />
            </div>
          }
        >
          <div className="optionName">
            {a.name}
            <small>
              {items.length} {items.length === 1 ? "file" : "files"}
            </small>
          </div>
          <div className="optionList">
            <button onClick={() => show("edit")}>
              <Pencil />
              <Roll text="Edit album" />
              <ArrowRight />
            </button>
            <button onClick={() => show("manage")}>
              <Crown />
              <Roll text="Manage uploads" />
              <ArrowRight />
            </button>
            <button onClick={() => show("add")}>
              <ImagePlus />
              <Roll text="Add files" />
              <ArrowRight />
            </button>
            <button onClick={() => show("share")}>
              <Share2 />
              <Roll text="Share album" />
              <ArrowRight />
            </button>
            <button className="danger" onClick={() => show("delete")}>
              <Trash2 />
              <Roll text="Delete album" />
              <ArrowRight />
            </button>
          </div>
        </Dialog>
      )}
      {pop === "delete" && (
        <Confirm
          title="Move this album to Trash?"
          cloth={a.cloth}
          art={
            <div className="optionBook">
              <Book a={a} item={coverItem(a, items)} />
            </div>
          }
          body={
            "“" +
            a.name +
            "” and its files will stay together in Trash until you restore or permanently delete this album."
          }
          close={close}
          yes={async () => {
            await trashAlbum(a);
            close();
            router.replace("/library/");
          }}
        />
      )}
    </section>
  );
});
function Browse({
  circle,
  sample = false,
  create,
}: {
  circle?: Circle;
  sample?: boolean;
  create: () => void;
}) {
  const { albums, media } = useStore(),
    [q, set] = useState(""),
    [filter, choose] = useState("All occasions");
  const group = sample
    ? demos
    : albums.filter((a) => !circle || a.circle === circle.id);
  const list = group.filter(
    (a) =>
      (filter === "All occasions" || a.type === filter) &&
      [a.name, a.place, a.type].some((s) =>
        s?.toLowerCase().includes(q.trim().toLowerCase()),
      ),
  );
  if (!group.length)
    return (
      <Empty
        icon={<SampleFan />}
        title={circle ? "A new circle" : "Your first album starts here"}
        desc={
          circle
            ? "Create an album here or edit an existing album to move it into this circle."
            : "Name an occasion, then add photos and videos from your camera roll."
        }
      >
        <button className="pill solid" onClick={create}>
          <Plus />
          Create an album
        </button>
        {!circle && (
          <Link href={url("samples")} className="row">
            Explore sample albums <ArrowRight />
          </Link>
        )}
      </Empty>
    );
  return (
    <>
      {!sample && (
        <div className="galleryBar row">
          <div className="search">
            <Search />
            <input
              aria-label="Search albums"
              placeholder="Search albums"
              value={q}
              onChange={(e) => set(e.target.value)}
            />
          </div>
          <select
            value={filter}
            aria-label="Filter occasions"
            onChange={(e) => choose(e.target.value)}
          >
            {["All occasions", ...types].map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </div>
      )}
      {list.length ? (
        <AlbumGrid albums={list} media={media} />
      ) : (
        <Empty
          title="No matching albums"
          desc="Try another search or occasion."
          icon={<Search />}
        >
          <button
            className="pill outline"
            onClick={() => {
              set("");
              choose("All occasions");
            }}
          >
            Reset filters
          </button>
        </Empty>
      )}
    </>
  );
}
export default function Studio() {
  const params = useSearchParams(),
    router = useRouter();
  const {
    albums,
    media,
    circles,
    ready,
    error,
    name,
    trash,
    removedAlbums,
    profile,
    syncIssue,
  } = useStore();
  const [pop, show] = useState(""),
    [small, collapse] = useState(false),
    [menu, toggle] = useState(false);
  const cid = params.get("circle"),
    aid = params.get("album"),
    circle = circles.find((c) => c.id === cid),
    a = [...albums, ...demos].find((x) => x.id === aid);
  const key = cid
    ? "circles"
    : aid
      ? a?.sample
        ? "samples"
        : "albums"
      : params.get("view") || "albums";
  const title =
    circle?.name ||
    (key === "settings" ? "Settings" : tabs.find((t) => t[0] === key)?.[1]);
  const local = media.filter((m) => !m.url);
  const deletedIds = new Set(removedAlbums.map((a) => a.id));
  const trashCount =
    removedAlbums.length + trash.filter((m) => !deletedIds.has(m.album)).length;
  const close = () => show("");
  function tour() {
    collapse(false);
    toggle(false);
    if (key !== "albums" || aid) router.push("/library/");
    show("tour");
  }
  useEffect(() => {
    toggle(false);
    window.scrollTo({ top: 0, behavior: "instant" });
    function esc(e: KeyboardEvent) {
      if (e.key === "Escape") toggle(false);
    }
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [params]);
  function newAlbum() {
    if (circle) show("album");
    else modal("create");
  }
  const [hover, onHover] = useState("");
  return (
    <MotionConfig
      reducedMotion="user"
      transition={{ duration: 0.5, ease: [0.22, 0.7, 0.24, 1] }}
    >
      <div
        data-view={key}
        className={
          "studio " + (small ? "compact " : "") + (menu ? "menuOpen" : "")
        }
      >
        <div className="studioSky" aria-hidden="true">
          <span />
        </div>
        <header className="studioTop row between">
          <div className="row">
            <button
              className="icon sideToggle"
              aria-label="Toggle sidebar"
              aria-expanded={!small}
              onClick={() => collapse(!small)}
            >
              <PanelLeft />
            </button>
            <button
              className="icon mobileToggle"
              aria-label="Menu"
              aria-expanded={menu}
              onClick={() => toggle(!menu)}
            >
              {menu ? <X /> : <Menu />}
            </button>
            <Logo />
          </div>
          <div className="row">
            <button
              id="searchTab"
              className="quick"
              aria-label="Quick search"
              aria-keyshortcuts="Control+k Meta+k"
              onClick={() => modal("search")}
            >
              <Search />
              <span>Search</span>
              <kbd aria-hidden="true" data-shortcut="Ctrl K" />
            </button>
            <ThemeButton />
            <button
              aria-label="New album"
              id="albumStart"
              className="pill solid"
              onClick={newAlbum}
            >
              <Plus />
              <Roll text="New album" />
            </button>
          </div>
        </header>
        {menu && (
          <button
            aria-label="Dismiss menu"
            className="menuShade"
            onClick={() => toggle(false)}
          />
        )}
        <aside className="side">
          <nav
            aria-label="Library"
            onMouseLeave={() => onHover("")}
            onClick={() => toggle(false)}
          >
            {tabs.map(([k, label, Icon]) => (
              <Link
                key={k}
                href={url(k)}
                id={k === "circles" ? "circleTab" : undefined}
                title={label}
                aria-description={
                  k === "trash" && trashCount
                    ? `${trashCount} in Trash`
                    : undefined
                }
                aria-label={label}
                aria-current={key === k ? "page" : undefined}
                className={key === k ? "active" : ""}
                onMouseEnter={() => onHover(k)}
                onFocus={() => onHover(k)}
                onBlur={() => onHover("")}
              >
                {hover === k && (
                  <motion.span
                    layoutId="navWash"
                    className="navWash"
                    transition={{ type: "spring", damping: 32, stiffness: 420 }}
                  />
                )}
                <Icon />
                <Roll text={label} />
                {k === "trash" && !!trashCount && (
                  <span
                    className="trashCounter"
                    aria-hidden="true"
                    data-count={trashCount}
                  />
                )}
                {key === k && (
                  <motion.span
                    className="navDot"
                    layoutId="navDot"
                    transition={{ type: "spring", stiffness: 370, damping: 32 }}
                  />
                )}
              </Link>
            ))}
          </nav>
          {circles.length > 0 && (
            <div className="savedCircles">
              <small>Circles</small>
              {circles.map((c) => (
                <Link
                  key={c.id}
                  href={"/library/?circle=" + c.id}
                  title={c.name}
                >
                  <span className="circleMark" style={tint(c.color)} />
                  <span>{c.name}</span>
                </Link>
              ))}
            </div>
          )}
          <div className="sideEnd">
            <button onClick={tour} title="Take a tour" aria-label="Take a tour">
              <BookOpen />
              <Roll text="Take a tour" />
            </button>
            <Link title="Help" aria-label="Help" href="/help/">
              <HelpCircle />
              <Roll text="Help" />
            </Link>
            <Link
              href={url("settings")}
              aria-label="Settings"
              title="Settings"
              className={"identityLink " + (key === "settings" ? "active" : "")}
              aria-current={key === "settings" ? "page" : undefined}
            >
              <Portrait compact name={name} />
              <Roll text="Settings" />
              <Settings />
            </Link>
          </div>
        </aside>
        <main className="desk" key={params.toString()}>
          {syncIssue && (
            <p className="syncIssue" role="alert">
              {syncIssue}{" "}
              <button className="underline" onClick={() => refresh()}>
                Retry
              </button>
            </p>
          )}
          {!ready ? (
            <p role="status">Opening library…</p>
          ) : error ? (
            <p role="alert">
              {error}{" "}
              <button className="underline" onClick={() => refresh()}>
                Retry
              </button>
            </p>
          ) : cloud && !profile && key !== "samples" ? (
            <SignIn inline />
          ) : !title || (aid && !a) || (cid && !circle) ? (
            <Empty
              heading="h1"
              title="Unavailable here"
              desc="Check the link or open the library where you created the album or circle."
            >
              <Link className="pill solid" href="/library/">
                My albums
              </Link>
            </Empty>
          ) : key === "trash" && !aid && !cid ? (
            <Trash from={params.get("from")} />
          ) : a ? (
            <Collection a={a} media={media} />
          ) : (
            <>
              {circle && (
                <Link className="row back" href={url("circles")}>
                  <ArrowLeft />
                  Circles
                </Link>
              )}
              <div className="studioHeading row between">
                <h1 key={title}>
                  <span>{title}</span>
                </h1>
                {key === "circles" &&
                  (circle ? (
                    <div className="row">
                      <button
                        className="pill outline"
                        onClick={() => show("circle")}
                      >
                        <Pencil />
                        Edit circle
                      </button>
                      <button
                        className="icon ghost"
                        aria-label="Delete circle"
                        onClick={() => show("remove")}
                      >
                        <Trash2 />
                      </button>
                    </div>
                  ) : (
                    <button
                      className="pill outline"
                      onClick={() => show("circle")}
                    >
                      <Plus />
                      New circle
                    </button>
                  ))}
              </div>
              {key === "albums" || key === "samples" || circle ? (
                <Browse
                  circle={circle}
                  sample={key === "samples"}
                  create={newAlbum}
                />
              ) : key === "settings" ? (
                <Preferences tour={tour} />
              ) : key === "circles" ? (
                circles.length ? (
                  <CircleList />
                ) : (
                  <Empty
                    title="Who’s in your circle?"
                    desc="Keep family reunions, road trips or weekends with friends together in the same collection."
                    icon={<Orbit color={0} />}
                  >
                    <button
                      className="pill solid"
                      onClick={() => show("circle")}
                    >
                      <Plus />
                      Create a circle
                    </button>
                  </Empty>
                )
              ) : key === "favorites" && !media.some((m) => m.favorite) ? (
                <Empty
                  title="Keep your favorites close"
                  desc="Tap the heart on any photo or video to find it here."
                  icon={<Heart />}
                >
                  <Link
                    href={local.length ? url("timeline") : url("samples")}
                    className="pill outline"
                  >
                    {local.length ? "Browse timeline" : "Explore sample albums"}{" "}
                    <ArrowRight />
                  </Link>
                </Empty>
              ) : key === "timeline" && !local.length ? (
                <Empty
                  title="Your timeline starts with a photo"
                  desc="Add files to an album to see them here, grouped by the day you added them."
                  icon={<CalendarDays />}
                >
                  {albums.length ? (
                    <Link className="pill solid" href={url("albums")}>
                      Choose an album <ArrowRight />
                    </Link>
                  ) : (
                    <button className="pill solid" onClick={newAlbum}>
                      <Plus /> Create an album
                    </button>
                  )}
                </Empty>
              ) : (
                <Gallery
                  items={
                    key === "favorites"
                      ? media.filter((m) => m.favorite)
                      : local
                  }
                  group={key === "timeline"}
                />
              )}
            </>
          )}
        </main>
        {pop === "circle" && <CircleForm close={close} c={circle} />}
        {pop === "album" && <AlbumForm circle={circle?.id} close={close} />}
        {pop === "remove" && circle && (
          <Confirm
            title="Delete this circle?"
            cloth={circle.color}
            art={
              <div className="guideExample">
                <Orbit color={circle.color} />
              </div>
            }
            body={
              "Remove “" +
              circle.name +
              "” from Circles? Your albums and files will stay in My albums."
            }
            close={close}
            yes={async () => {
              await removeCircle(circle.id);
              close();
              router.replace(url("circles"));
            }}
          />
        )}
        {pop === "tour" && <Tour close={close} />}
      </div>
    </MotionConfig>
  );
}
