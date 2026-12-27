"use client";
import { cloud } from "./data";
import { AccountSettings } from "./account";
import { preference } from "./store";
import { useState, useRef, useEffect } from "react";
import {
  ArrowUpRight,
  Check,
  ArrowRight,
  Pencil,
  Sun,
  Moon,
} from "lucide-react";
import Link from "next/link";
import { useStore, theme, change, notify } from "./store";
import { Roll } from "./print";
import { initials } from "./circle";
import { bytes } from "./model";
export function Portrait({
  name,
  compact = false,
}: {
  name: string;
  compact?: boolean;
}) {
  const hue =
    Array.from(name.trim()).reduce((sum, v) => sum + v.codePointAt(0)!, 0) %
    360;
  return (
    <span
      className="portrait"
      data-initials={compact ? initials(name) : undefined}
      aria-hidden="true"
    >
      <span style={{ filter: "hue-rotate(" + hue + "deg)" }} />
      {!compact && initials(name)}
    </span>
  );
}
export function Preferences({ tour }: { tour: () => void }) {
  const { name, dark, media, albums, trash, profile } = useStore(),
    [value, set] = useState(name),
    [editing, edit] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!editing) set(name);
  }, [name, editing]);
  const local = [...media, ...trash].filter((m) => !m.url);
  const storage = local.reduce((n, m) => n + m.size, 0);
  const videos = local.filter((m) => m.type.startsWith("video")).length;
  async function save() {
    try {
      const clean = value.trim();
      if (cloud) await preference({ name: clean });
      else localStorage.setItem("oa-name", clean);
      change({ name: clean });
      set(clean);
      edit(false);
      notify("Name saved");
    } catch {
      notify("Could not save your display name.");
    }
  }
  return (
    <div className="preferences">
      <section className="signature">
        <button
          className="portraitBtn"
          onClick={() => {
            edit(true);
            requestAnimationFrame(() => input.current?.focus());
          }}
          aria-label="Edit display name"
        >
          <Portrait name={value} />
          <i>
            <Pencil />
          </i>
        </button>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          {editing ? (
            <>
              <input
                ref={input}
                aria-label="Display name"
                placeholder="Your name"
                value={value}
                onChange={(e) => set(e.target.value)}
                maxLength={60}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    edit(false);
                    set(name);
                  }
                }}
              />
              <button className="icon" aria-label="Save display name">
                <Check />
              </button>
            </>
          ) : (
            <button
              type="button"
              className="displayName"
              onClick={(e) => {
                e.preventDefault();
                edit(true);
                requestAnimationFrame(() => input.current?.focus());
              }}
            >
              {name || "Add your name"}
            </button>
          )}
        </form>
        <p>Shown beside photos and videos you add.</p>
      </section>
      <div className="settingRows">
        <section>
          <div>
            <h2>Appearance</h2>
            <p>Choose how AlbumDays looks.</p>
          </div>
          <div className="themes">
            {["Light", "Dark"].map((l, i) => (
              <button
                key={l}
                aria-pressed={Number(dark) === i}
                onClick={(e) => {
                  if (Number(dark) !== i) theme(e.currentTarget);
                }}
              >
                <span className="modeArt">{!i ? <Sun /> : <Moon />}</span>
                <span>
                  {l}
                  {Number(dark) === i && <Check />}
                </span>
              </button>
            ))}
          </div>
        </section>
        <section>
          <div>
            <h2>{cloud ? "In your library" : "On this device"}</h2>
            <p>
              Includes files in{" "}
              <Link className="underline" href="/library/?view=trash">
                Trash
              </Link>
              . Keep a separate backup of important originals.
            </p>
          </div>
          <div className="dataUnits">
            {[
              [albums.length, "Albums"],
              [local.length - videos, "Photos"],
              [videos, "Videos"],
              [bytes(storage), "Originals"],
            ].map(([v, l]) => (
              <span key={l}>
                <b>{v}</b>
                <small>{l}</small>
              </span>
            ))}
          </div>
        </section>
        <AccountSettings key={profile?.id || "local"} />
        <div className="settingsLinks">
          <button onClick={tour}>
            <Roll text="Start tour" />
            <ArrowRight />
          </button>
          <Link href="/help/">
            <Roll text="Help center" />
            <ArrowUpRight />
          </Link>
          <Link href="/privacy/">
            <Roll text="Privacy" />
            <ArrowUpRight />
          </Link>
        </div>
      </div>
    </div>
  );
}
