"use client";
import Link from "next/link";
import { useRouter, usePathname } from "next/navigation";
import { useEffect, useState, useRef, ReactNode, CSSProperties } from "react";
import {
  ArrowUpRight,
  ArrowRight,
  Moon,
  Sun,
  Menu,
  X,
  Search,
  Plus,
  Images,
  CalendarDays,
  Settings,
  Check,
  HelpCircle,
  Users,
} from "lucide-react";
import { useStore, modal, start, theme } from "./store";
import { detail } from "./data";
import { demos } from "./model";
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
        <Link href="/#how">How it works</Link>
        <Link href="/#occasions">Occasions</Link>
        <Link href="/#faq">FAQs</Link>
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
}: {
  title: string;
  children: ReactNode;
  close?: () => void;
  type?: string;
  style?: CSSProperties;
  busy?: boolean;
}) {
  const el = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = el.current!;
    d.showModal();
    (d.querySelector("[data-focus]") as HTMLElement)?.focus();
    return () => d.close();
  }, []);
  function exit() {
    if (busy) return;
    const d = el.current!;
    if (d.classList.contains("exiting")) return;
    d.classList.add("exiting");
    setTimeout(
      close,
      matchMedia("(prefers-reduced-motion:reduce)").matches ? 0 : 155,
    );
  }
  return (
    <dialog
      className={"dialog " + type}
      style={style}
      ref={el}
      onCancel={(e) => {
        e.preventDefault();
        exit();
      }}
      aria-label={title}
      onClick={(e) => {
        if (e.target === el.current) exit();
      }}
    >
      <div className="dialogInside">
        <div className="row between">
          <h2>{title}</h2>
          <button
            className="icon ghost"
            disabled={busy}
            onClick={exit}
            aria-label="Close"
          >
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
import { AlbumForm } from "./editor";
export { AlbumForm };
function Palette() {
  const [term, setTerm] = useState(""),
    [pos, setPos] = useState(0),
    r = useRouter(),
    { albums, circles } = useStore();
  function go(url: string) {
    modal();
    r.push(url);
  }
  const commands = [
    { label: "Create an album", Icon: Plus, run: () => modal("create") },
    { label: "My albums", Icon: Images, run: () => go("/library/") },
    { label: "Circles", Icon: Users, run: () => go("/library/?view=circles") },
    {
      label: "Timeline",
      Icon: CalendarDays,
      run: () => go("/library/?view=timeline"),
    },
    {
      label: "Settings",
      Icon: Settings,
      run: () => go("/library/?view=settings"),
    },
    {
      label: "Switch theme",
      Icon: Moon,
      run: () => {
        theme();
        modal();
      },
    },
    { label: "Help center", Icon: HelpCircle, run: () => go("/help/") },
    ...circles.map((c) => ({
      label: c.name,
      Icon: Users,
      run: () => go("/library/?circle=" + c.id),
    })),
    ...[...albums, ...demos].map((a) => ({
      label: a.name + (a.sample ? " · Example" : ""),
      Icon: Images,
      run: () => go(detail(a.id)),
    })),
  ].filter((o) => o.label.toLowerCase().includes(term.trim().toLowerCase()));
  return (
    <Dialog title="Quick search">
      <div className="search">
        <Search />
        <input
          aria-label="Search commands"
          data-focus
          placeholder="Find albums, circles and actions"
          value={term}
          onChange={(e) => {
            setTerm(e.target.value);
            setPos(0);
          }}
          onKeyDown={(e) => {
            if (!commands.length) return;
            if (e.key === "Enter") commands[pos]?.run();
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              const n =
                (pos + (e.key === "ArrowDown" ? 1 : -1) + commands.length) %
                commands.length;
              setPos(n);
              document
                .getElementById("cmd" + n)
                ?.scrollIntoView({ block: "nearest" });
            }
          }}
        />
      </div>
      <div className="commands">
        {commands.map(({ label, Icon, run }, i) => (
          <button
            key={i}
            id={"cmd" + i}
            onClick={run}
            onMouseMove={() => setPos(i)}
            className={i === pos ? "active" : ""}
          >
            <Icon />
            {label}
          </button>
        ))}
        {!commands.length && <p>No matches. Try a shorter search.</p>}
      </div>
    </Dialog>
  );
}
export function Controller() {
  const { toast, modal: active } = useStore(),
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
      </div>
    </>
  );
}
