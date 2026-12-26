"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, useRef, ReactNode, CSSProperties } from "react";
import { ArrowUpRight, Moon, Sun, Menu, X, Plus, Check } from "lucide-react";
import { useStore, modal, start, theme, notify } from "./store";
import { Palette } from "./finder";
export function Logo() {
  return (
    <Link className="logo" href="/" aria-label="OneAlbum home">
      <svg width="38" height="38" viewBox="0 0 44 44" fill="none" aria-hidden>
        <g
          stroke="currentColor"
          strokeWidth="2.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="m13 34-3 .7q-3 .7-3.7-2.3L2.9 13.6q-.6-3 2.6-3.6L22 6.6q3.1-.6 3.8 2.6" />
          <g transform="rotate(9 26 24)">
            <rect x="14" y="12" width="25" height="25" rx="4" />
            <circle
              cx="31.5"
              cy="19.5"
              r="2.4"
              fill="currentColor"
              stroke="none"
            />
            <path d="m14 30 6.8-6a2 2 0 0 1 2.6 0l7.4 7.4 3-2.6a2 2 0 0 1 2.6 0L39 31" />
          </g>
        </g>
      </svg>
      OneAlbum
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
];
function ProductLinks() {
  const path = usePathname();
  return sections.map(([href, label]) => (
    <Link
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
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.key === "Escape") close();
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  return (
    <header className="header">
      <Logo />
      <nav className={menu ? "opened" : ""} onClick={close} aria-label="Main">
        <ProductLinks />
        <Link className="mobileLink" href="/#how">
          How it works
        </Link>
        <Link className="mobileLink" href="/help/">
          Help center
        </Link>
      </nav>
      <div className="row">
        <ThemeButton />
        <Link className="pill outline" href="/library/">
          My albums <ArrowUpRight size={17} />
        </Link>
        <button
          className="icon hamburger"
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
      <Logo />
      <div className="row flex-wrap">
        <ProductLinks />
        <Link href="/library/">My albums</Link>
        <Link href="/help/">Help</Link>
        <Link href="/privacy/">Privacy</Link>
        <Link href="/terms/">Terms</Link>
      </div>
      <small>© 2026 OneAlbum</small>
    </footer>
  );
}
export function Create({
  children = "Create an album",
}: {
  children?: ReactNode;
}) {
  return (
    <button className="pill solid" onClick={() => modal("create")}>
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
import { AlbumForm } from "./editor";
export { AlbumForm };
export function Controller() {
  const { toast, undo, modal: active } = useStore(),
    path = usePathname();
  useEffect(start, []);
  useEffect(() => {
    modal();
    function key(e: KeyboardEvent) {
      if (
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === "k" &&
        !path.includes("guest")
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
      {active === "create" && <AlbumForm />}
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
