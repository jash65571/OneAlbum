"use client";
import { useState, useEffect, useRef, FormEvent } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";
import { motion, MotionConfig } from "motion/react";
import {
  Search,
  Heart,
  Images,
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
  Monitor,
  Check,
  BookOpen,
  X,
  Compass,
  MapPin,
  Menu,
  ArrowUpRight,
  FolderOpen,
} from "lucide-react";
import { detail, fmt } from "./data";
import {
  type Circle,
  type Album,
  type Media,
  demos,
  types,
  bytes,
} from "./model";
import { useStore, change, save, remove, notify, theme, modal } from "./store";
import { Logo, ThemeButton, Dialog, AlbumForm, Create } from "./ui";
import { Empty, Thumb, Confirm, UploadForm, Gallery } from "./media";
import { Share } from "./share";
const tabs = [
  ["albums", "My albums", Images],
  ["timeline", "Timeline", CalendarDays],
  ["favorites", "Favorites", Heart],
  ["circles", "Circles", Users],
  ["samples", "Sample albums", Compass],
] as const;
const url = (key: string) =>
  key === "albums" ? "/library/" : "/library/?view=" + key;
function CircleForm({ c, close }: { c?: Circle; close: () => void }) {
  const [error, set] = useState(""),
    circles = useStore((s) => s.circles);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const name = String(new FormData(e.currentTarget).get("name")).trim();
    if (!name) return set("Enter a circle name.");
    if (
      circles.some(
        (x) => x.id !== c?.id && x.name.toLowerCase() === name.toLowerCase(),
      )
    )
      return set("You already have a circle with that name.");
    try {
      await save("circles", { id: c?.id || crypto.randomUUID(), name });
      close();
      notify(c ? "Circle renamed" : "Circle created");
    } catch {
      set("Unable to save this circle.");
    }
  }
  return (
    <Dialog title={c ? "Rename circle" : "New circle"} close={close}>
      <form className="form" onSubmit={submit}>
        <label>
          Circle name
          <input
            name="name"
            data-focus
            required
            maxLength={60}
            placeholder="e.g. College friends"
            defaultValue={c?.name}
          />
        </label>
        <p>
          Group related albums together in this browser. Creating a circle
          doesn’t invite anyone.
        </p>
        {error && <p role="alert">{error}</p>}
        <button className="pill solid">
          {c ? "Save changes" : "Create circle"}
        </button>
      </form>
    </Dialog>
  );
}
function Preferences({ tour }: { tour: () => void }) {
  const { name, dark, media } = useStore(),
    [value, set] = useState(name);
  return (
    <div className="prefs">
      <section>
        <h3>Display name</h3>
        <p>Used by default when you add photos and videos.</p>
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault();
            try {
              localStorage.setItem("oa-name", value.trim());
              change({ name: value.trim() });
              notify("Name saved");
            } catch {
              notify("Could not save preferences");
            }
          }}
        >
          <input
            aria-label="Display name"
            value={value}
            placeholder="Me"
            maxLength={60}
            onChange={(e) => set(e.target.value)}
          />
          <button className="pill solid">Save</button>
        </form>
      </section>
      <section>
        <h3>Appearance</h3>
        <div className="switch">
          {["Light", "Dark"].map((l, i) => (
            <button
              key={l}
              aria-pressed={Number(dark) === i}
              onClick={() => {
                if (Number(dark) !== i) theme();
              }}
            >
              {l}
            </button>
          ))}
        </div>
      </section>
      <section>
        <h3>Browser storage</h3>
        <p>
          {bytes(media.reduce((n, m) => n + m.size, 0))} in original files.
          Albums and circles are local to this browser. Export your originals
          before clearing site data.
        </p>
        <Link className="row" href="/privacy/">
          Privacy <ArrowUpRight />
        </Link>
      </section>
      <section>
        <h3>Learn OneAlbum</h3>
        <div className="row flex-wrap">
          <button className="pill outline" onClick={tour}>
            <Compass />
            Start tour
          </button>
          <Link className="pill outline" href="/help/">
            Help center
          </Link>
        </div>
      </section>
    </div>
  );
}
function Tour({ close }: { close: () => void }) {
  const [step, set] = useState(0),
    el = useRef<HTMLDialogElement>(null);
  const data = [
    [
      "albumStart",
      "Start with an album",
      "Give your album a name, then choose photos or videos from your device.",
    ],
    [
      "circleTab",
      "Keep a group together",
      "Use circles to group albums for family, friends or a recurring event.",
    ],
    [
      "searchTab",
      "Jump anywhere",
      "Press Ctrl K or ⌘ K to search by name, start another album or open settings.",
    ],
  ];
  useEffect(() => {
    const d = el.current!,
      target = document.getElementById(data[step][0])!;
    function update() {
      const box = target.getBoundingClientRect();
      d.style.left = Math.max(12, Math.min(innerWidth - 336, box.x)) + "px";
      d.style.top =
        Math.max(12, Math.min(innerHeight - 280, box.bottom + 14)) + "px";
      d.style.setProperty(
        "--marker",
        Math.min(
          282,
          Math.max(16, box.x + box.width / 2 - parseInt(d.style.left)),
        ) + "px",
      );
    }
    d.showModal();
    update();
    window.addEventListener("resize", update);
    return () => {
      d.close();
      window.removeEventListener("resize", update);
    };
  }, [step]);
  return (
    <dialog ref={el} className="tour" onCancel={close}>
      <small>0{step + 1} / 03</small>
      <h3>{data[step][1]}</h3>
      <p>{data[step][2]}</p>
      <div className="row between">
        <button onClick={close}>Skip tour</button>
        <button
          className="pill solid"
          onClick={() => (step === 2 ? close() : set(step + 1))}
        >
          {step === 2 ? "Finish" : "Next"}
          <ArrowRight />
        </button>
      </div>
    </dialog>
  );
}
function AlbumGrid({ albums, media }: { albums: Album[]; media: Media[] }) {
  return (
    <div className="albumGrid">
      {albums.map((a) => {
        const set = media.filter((m) => m.album === a.id),
          cover = set.find((m) => m.id === a.cover) || set[0];
        return (
          <Link key={a.id} href={detail(a.id)} className="albumCard">
            <motion.div layoutId={"cover-" + a.id} className="cover">
              {cover ? <Thumb m={cover} /> : <Images />}
            </motion.div>
            <h3>{a.name}</h3>
            <small>
              {fmt(a.date)} · {set.length} {set.length === 1 ? "file" : "files"}
            </small>
          </Link>
        );
      })}
    </div>
  );
}
function Collection({ a, media }: { a: Album; media: Media[] }) {
  const [pop, show] = useState(""),
    [initial, files] = useState<File[]>([]),
    router = useRouter();
  const close = () => {
    show("");
    files([]);
  };
  const items = media
    .filter((m) => m.album === a.id)
    .sort((x, y) => Number(y.id === a.cover) - Number(x.id === a.cover));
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
      <Link className="back row" href={url(a.sample ? "samples" : "albums")}>
        <ArrowLeft />
        {a.sample ? "Sample albums" : "My albums"}
      </Link>
      <div className="studioHeading row between">
        <div>
          <h1>{a.name}</h1>
          <div className="meta">
            {a.sample ? "Sample · " : ""}
            {a.type} · {fmt(a.date)}
            {a.place && " · " + a.place}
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
          desc="Choose photos and videos or drop them here. Your originals stay in this browser."
          icon={<Upload />}
        >
          <button className="pill outline" onClick={() => show("add")}>
            Choose files
          </button>
        </Empty>
      )}
      {pop === "add" && (
        <UploadForm album={a} close={close} initial={initial} />
      )}
      {pop === "edit" && <AlbumForm album={a} close={close} />}
      {pop === "share" && <Share a={a} items={items} close={close} />}
      {pop === "options" && (
        <Dialog title="Album options" close={close}>
          <div className="commands">
            <button onClick={() => show("edit")}>
              <Pencil />
              Edit album
            </button>
            <button className="danger" onClick={() => show("delete")}>
              <Trash2 />
              Delete album
            </button>
          </div>
        </Dialog>
      )}
      {pop === "delete" && (
        <Confirm
          title="Delete this album?"
          body={
            "“" +
            a.name +
            "” and all " +
            items.length +
            " files will be deleted from this browser. This can’t be undone."
          }
          close={close}
          yes={async () => {
            await remove("albums", a.id);
            close();
            router.replace("/library/");
            notify("Album deleted");
          }}
        />
      )}
    </section>
  );
}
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
  const { albums, media, circles, ready, error } = useStore();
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
  return (
    <MotionConfig
      reducedMotion="user"
      transition={{ duration: 0.5, ease: [0.22, 0.7, 0.24, 1] }}
    >
      <div
        className={
          "studio " + (small ? "compact " : "") + (menu ? "menuOpen" : "")
        }
      >
        <header className="studioTop row between">
          <div className="row">
            <button
              className="icon sideToggle"
              aria-label="Toggle sidebar"
              onClick={() => collapse(!small)}
            >
              <PanelLeft />
            </button>
            <button
              className="icon mobileToggle"
              aria-label="Menu"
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
              onClick={() => modal("search")}
            >
              <Search />
              <span>Search</span>
              <kbd>Ctrl K</kbd>
            </button>
            <ThemeButton />
            <button
              aria-label="New album"
              id="albumStart"
              className="pill solid"
              onClick={newAlbum}
            >
              <Plus />
              <span>New album</span>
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
          <nav>
            {tabs.map(([k, label, Icon]) => (
              <Link
                id={k === "circles" ? "circleTab" : undefined}
                title={label}
                aria-label={label}
                className={key === k ? "active" : ""}
                key={k}
                href={url(k)}
              >
                <Icon />
                <span>{label}</span>
              </Link>
            ))}
          </nav>
          <div className="sideEnd">
            <button onClick={tour} title="Take a tour" aria-label="Take a tour">
              <BookOpen />
              <span>Take a tour</span>
            </button>
            <Link title="Help" aria-label="Help" href="/help/">
              <HelpCircle />
              <span>Help</span>
            </Link>
            <Link
              href={url("settings")}
              title="Settings"
              aria-label="Settings"
              className={key === "settings" ? "active" : ""}
            >
              <Settings />
              <span>Settings</span>
            </Link>
            <div className="note">
              <Monitor />
              <span>On this browser</span>
            </div>
          </div>
        </aside>
        <main className="desk" key={params.toString()}>
          {!ready ? (
            <p role="status">Opening library…</p>
          ) : error ? (
            <p role="alert">{error}</p>
          ) : !title || (aid && !a) || (cid && !circle) ? (
            <Empty
              title="Unavailable here"
              desc="Check the link or open it in the browser where you created the album or circle."
            >
              <Link className="pill solid" href="/library/">
                My albums
              </Link>
            </Empty>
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
                <h1>{title}</h1>
                {key === "circles" &&
                  (circle ? (
                    <div className="row">
                      <button
                        className="pill outline"
                        onClick={() => show("circle")}
                      >
                        <Pencil />
                        Rename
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
                  <div className="circleList">
                    {circles.map((c) => (
                      <Link
                        key={c.id}
                        href={"/library/?circle=" + c.id}
                        className="row"
                      >
                        <Users />
                        <strong>{c.name}</strong>
                        <small>
                          {albums.filter((a) => a.circle === c.id).length}{" "}
                          albums
                        </small>
                        <ArrowRight />
                      </Link>
                    ))}
                  </div>
                ) : (
                  <Empty
                    title="Who’s in your circle?"
                    desc="Keep family reunions, road trips or weekends with friends together in the same collection."
                    icon={<Users />}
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
                />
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
            body="Your albums and files will stay in My albums."
            close={close}
            yes={async () => {
              await remove("circles", circle.id);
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
