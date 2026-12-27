"use client";
import Link from "next/link";
import { signal } from "./signal";
import { usePathname } from "next/navigation";
import { useEffect, useState, useRef, ReactNode, CSSProperties } from "react";
import { ArrowUpRight, Moon, Sun, Menu, X, Plus, Check } from "lucide-react";
import { useStore, modal, start, theme, notify } from "./store";
import dynamic from "next/dynamic";
import { change } from "./store";
import pages from "../growth/pages.json";
const Palette = dynamic(() => import("./finder").then((m) => m.Palette), {
  ssr: false,
});
import { Lockup } from "./brand";
export function Logo({ primary = false }: { primary?: boolean }) {
  return (
    <Link
      prefetch={false}
      className="logo"
      href="/"
      aria-label="AlbumDays home"
    >
      <Lockup primary={primary} />
    </Link>
  );
}
export function ThemeButton() {
  const dark = useStore((s) => s.dark);
  return (
    <button
      className="icon themeBtn"
      aria-label={dark ? "Light mode" : "Dark mode"}
      title={dark ? "Light mode" : "Dark mode"}
      onClick={(e) => theme(e.currentTarget)}
    >
      <Moon className="moon" />
      <Sun className="sun" />
    </button>
  );
}
const sections = [
  ["features", "Features"],
  ["use-cases", "Use cases"],
  ["pricing", "Pricing"],
  ["guides", "Guides"],
];
function ProductLinks() {
  const path = usePathname();
  return sections.map(([href, label]) => (
    <Link
      prefetch={false}
      key={href}
      href={"/" + href + "/"}
      aria-current={path.replace(/\/$/, "") === "/" + href ? "page" : undefined}
    >
      {label}
    </Link>
  ));
}
export function ProductMenu() {
  const [open, set] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    function dismiss(e: Event) {
      if (!root.current?.contains(e.target as Node)) set(false);
    }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
    };
  }, [open]);
  return (
    <div
      className="productMenu"
      ref={root}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          set(false);
          root.current?.querySelector("button")?.focus();
        }
      }}
    >
      <button
        className="icon"
        aria-label="Menu"
        aria-expanded={open}
        aria-controls="productNav"
        onClick={() => set(!open)}
      >
        {open ? <X /> : <Menu />}
      </button>
      <nav
        id="productNav"
        aria-label="Main"
        className={open ? "expanded" : ""}
        onClick={() => set(false)}
      >
        <ProductLinks />
        <a href="#how">How it works</a>
        <Link href="/help/">Help center</Link>
      </nav>
    </div>
  );
}
export function Header() {
  const [menu, setMenu] = useState(false);
  const close = () => setMenu(false);
  const header = useRef<HTMLElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!menu) return;
    function outside(e: Event) {
      if (!header.current?.contains(e.target as Node)) close();
    }
    function key(e: KeyboardEvent) {
      if (e.key === "Escape") {
        close();
        toggle.current?.focus();
      }
    }
    header.current?.querySelector<HTMLElement>("nav a")?.focus();
    window.addEventListener("keydown", key);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    return () => {
      window.removeEventListener("keydown", key);
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
    };
  }, [menu]);
  return (
    <header className="header" ref={header}>
      <Logo />
      <nav
        id="siteNav"
        className={menu ? "opened" : ""}
        onClick={(event) => {
          if ((event.target as Element).closest("button"))
            toggle.current?.focus();
          close();
        }}
        aria-label="Main"
      >
        <ProductLinks />
        <Link className="mobileLink" href="/#how">
          How it works
        </Link>
        <Link className="mobileLink" href="/help/">
          Help center
        </Link>
        <ThemeButton />
      </nav>
      <div className="row">
        <ThemeButton />
        <Link prefetch={false} className="pill outline" href="/library/">
          My albums <ArrowUpRight size={17} />
        </Link>
        <button
          ref={toggle}
          className="icon hamburger"
          aria-controls="siteNav"
          aria-expanded={menu}
          aria-label="Menu"
          onClick={() => setMenu(!menu)}
        >
          {menu ? <X /> : <Menu />}
        </button>
      </div>
    </header>
  );
}
export function Footer() {
  return (
    <footer className="footer">
      <Logo primary />
      <div className="row flex-wrap">
        <ProductLinks />
        <Link prefetch={false} href="/library/">
          My albums
        </Link>
        <Link href="/help/">Help</Link>
        <Link href="/brand-kit/">Brand kit</Link>
        <Link prefetch={false} href="/guides/partners/">
          Event teams
        </Link>
        <Link href="/privacy/">Privacy</Link>
        <Link href="/terms/">Terms</Link>
        <Link href="/acceptable-use/">Acceptable use</Link>
        <Link href="/refunds/">Refunds</Link>
        <Link href="/support/">Support</Link>
      </div>
      <small>© 2026 AlbumDays</small>
    </footer>
  );
}
export function Create({
  children = "Create an album",
}: {
  children?: ReactNode;
}) {
  return (
    <button
      className="pill solid"
      onClick={() => {
        signal("start");
        modal("create");
      }}
    >
      <Plus size={20} />
      {children}
    </button>
  );
}
export function Dialog({
  title,
  children,
  close = () => modal(),
  type = "",
  style,
  busy = false,
  artwork,
  onFiles,
}: {
  title: string;
  children: ReactNode;
  close?: () => void;
  type?: string;
  style?: CSSProperties;
  busy?: boolean;
  artwork?: ReactNode;
  onFiles?: (files: File[]) => void;
}) {
  const el = useRef<HTMLDialogElement>(null);
  const closing = useRef<number | undefined>(undefined);
  const closeTouch = useRef<{ id: number; x: number; y: number } | null>(null);
  const viewer = type === "viewer";
  const [over, hover] = useState(false);
  useEffect(() => {
    const d = el.current!;
    d.showModal();
    const focus = d.querySelector<HTMLElement>("[data-focus]");
    focus?.focus({ preventScroll: true });
    return () => {
      window.clearTimeout(closing.current);
      d.close();
    };
  }, []);
  function exit() {
    if (busy) return;
    const d = el.current!;
    if (d.classList.contains("exiting")) return;
    d.classList.add("exiting");
    closing.current = window.setTimeout(
      close,
      matchMedia("(prefers-reduced-motion:reduce)").matches ? 0 : 180,
    );
  }
  return (
    <dialog
      ref={el}
      style={style}
      aria-label={title}
      className={
        (viewer ? "dialog viewer" : "folio " + type) + (over ? " dragging" : "")
      }
      onCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        exit();
      }}
      onClickCapture={(e) => {
        if (closing.current !== undefined) {
          e.preventDefault();
          e.stopPropagation();
        }
      }}
      onClick={(e) => {
        if (
          e.target === el.current ||
          (e.target instanceof Element &&
            e.target.closest("[data-dismiss-sheet]")?.closest("dialog") ===
              el.current)
        )
          exit();
      }}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.stopPropagation();
        e.preventDefault();
        if (!busy && onFiles) {
          e.dataTransfer.dropEffect = "copy";
          hover(true);
        }
      }}
      onDragLeave={(e) => {
        if (
          !(e.relatedTarget instanceof Node) ||
          !e.currentTarget.contains(e.relatedTarget)
        )
          hover(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        hover(false);
        if (!busy && e.dataTransfer.files.length)
          onFiles?.(Array.from(e.dataTransfer.files));
      }}
    >
      <div className={viewer ? "dialogInside" : "folioInside"}>
        {viewer ? (
          <>
            <div className="row between">
              <h2>{title}</h2>
              <button
                className="icon ghost"
                aria-label="Close"
                onClick={exit}
                onPointerDown={(e) => {
                  closeTouch.current =
                    e.pointerType === "touch" && e.isPrimary
                      ? { id: e.pointerId, x: e.clientX, y: e.clientY }
                      : null;
                }}
                onPointerCancel={() => {
                  closeTouch.current = null;
                }}
                onPointerUp={(e) => {
                  // A browser can suppress the click immediately after a flick.
                  // The dialog stays modal through its exit and ignores a second click.
                  const start = closeTouch.current;
                  closeTouch.current = null;
                  if (
                    start?.id === e.pointerId &&
                    Math.hypot(e.clientX - start.x, e.clientY - start.y) < 12
                  )
                    exit();
                }}
              >
                <X />
              </button>
            </div>
            {children}
          </>
        ) : (
          <>
            <button
              className="foldClose"
              type="button"
              disabled={busy}
              onClick={exit}
              aria-label="Close"
            >
              <X />
            </button>
            {artwork && <div className="folioArt">{artwork}</div>}
            <div className="folioBody">
              <header className="folioHead">
                <h2 key={title}>
                  <span>{title}</span>
                </h2>
              </header>
              {children}
            </div>
          </>
        )}
      </div>
    </dialog>
  );
}
import { cloud, upgradeOrigin, base } from "./data";
const SignIn = dynamic(() => import("./account").then((m) => m.SignIn), {
  ssr: false,
});
export const AlbumForm = dynamic(
  () => import("./editor").then((m) => m.AlbumForm),
  { ssr: false },
);
export function Controller() {
  const {
      toast,
      undo,
      modal: active,
      profile,
      ready,
      error,
      albums,
      removedAlbums,
      media,
      circles,
      trash,
    } = useStore(),
    path = usePathname();
  // Reading a public guide must never hydrate a private library. Start on an
  // explicit account action or a route that needs the session. Keep the owner
  // connection alive after that, but always tear it down on a guest boundary.
  const guest = cloud && path.includes("/guest/");
  const route = path.replace(/^\//, "").replace(/\/$/, "");
  const [connected, connect] = useState(false);
  const needsSession =
    !cloud ||
    guest ||
    !pages.includes(route) ||
    route === "support" ||
    !!active ||
    connected;
  useEffect(() => {
    if (!needsSession) {
      change({ dark: document.documentElement.dataset.theme === "dark" });
      return;
    }
    connect(!guest);
    return start();
  }, [needsSession, guest]);
  useEffect(() => {
    document.documentElement.lang =
      document.querySelector("main[lang]")?.getAttribute("lang") || "en";
    if (!path.includes("/guest/")) signal("visit");
  }, [path]);
  const legacy = Boolean(
    !cloud && upgradeOrigin && ready && !error && !path.includes("/guest/"),
  );
  const hasData = !!(
    albums.length ||
    removedAlbums.length ||
    circles.length ||
    trash.length ||
    media.some((m) => !m.url || m.favorite)
  );
  useEffect(() => {
    if (!legacy || hasData || location.hostname !== "jash65571.github.io")
      return;
    const params = new URLSearchParams(location.search);
    if (params.has("legacy") || params.has("album") || params.has("circle"))
      return;
    const safe = new URL(upgradeOrigin);
    safe.pathname = location.pathname;
    if (params.get("view")) safe.searchParams.set("view", params.get("view")!);
    location.replace(safe);
  }, [legacy, hasData, path]);
  useEffect(() => {
    modal();
    function key(e: KeyboardEvent) {
      if (
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === "k" &&
        !path.includes("/guest/")
      ) {
        e.preventDefault();
        if (!document.querySelector("dialog[open]")) modal("search");
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [path]);
  return (
    <>
      {legacy && hasData && (
        <aside className="moveLibrary">
          This copy is saved in this browser.{" "}
          <Link href="/library/?view=settings&legacy=1#transfer">
            Export library
          </Link>{" "}
          <a href={upgradeOrigin + base + "/library/"}>
            Open cloud library <ArrowUpRight size={16} />
          </a>
        </aside>
      )}
      {cloud &&
      ready &&
      !profile &&
      (active === "signin" || active === "create") ? (
        <SignIn close={() => modal()} />
      ) : (
        active === "create" && (!cloud || profile) && <AlbumForm />
      )}
      {active === "search" && <Palette />}
      <div aria-live="polite" className={"toast " + (toast ? "shown" : "")}>
        {toast && <Check />}
        {toast}
        {undo && (
          <button
            onClick={async () => {
              notify("");
              try {
                await undo();
              } catch {
                notify("Check Trash to restore these items.");
              }
            }}
          >
            Undo
          </button>
        )}
      </div>
    </>
  );
}
