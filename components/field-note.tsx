"use client";
import { signal } from "./signal";
import { useEffect, useState } from "react";
import { ArrowUpRight, CalendarPlus } from "lucide-react";
import Link from "next/link";
import { featured, due } from "../growth/editions.mjs";

export function DailyNote() {
  const [now, set] = useState(0);
  useEffect(() => {
    let handle: ReturnType<typeof setTimeout>;
    const update = () => {
      clearTimeout(handle);
      const t = Date.now();
      set(t);
      handle = setTimeout(update, 86400000 - (t % 86400000) + 100);
    };
    update();
    window.addEventListener("pageshow", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      clearTimeout(handle);
      window.removeEventListener("pageshow", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  const item = featured(now);
  const recent = due(now)
    .filter((x) => x.id !== item?.id)
    .reverse()
    .slice(0, 6);
  return (
    <section className="jDaily" aria-label="Field notes">
      {item ? (
        <>
          <div>
            <small>
              Field notes / {item.kind} {String(item.number).padStart(2, "0")}
            </small>
            <h2>{item.title}</h2>
          </div>
          <div>
            <p>{item.text}</p>
            <Link href={"/guides/" + item.link} className="row underline">
              Open the guide <ArrowUpRight />
            </Link>
            {recent.length > 0 && (
              <details className="jBack">
                <summary>Previous field notes</summary>
                {recent.map((p) => (
                  <div key={p.id}>
                    <h3>{p.title}</h3>
                    <p>{p.text}</p>
                    <Link
                      prefetch={false}
                      className="underline"
                      href={"/guides/" + p.link}
                    >
                      Read the guide <ArrowUpRight size={15} />
                    </Link>
                  </div>
                ))}
              </details>
            )}
          </div>
        </>
      ) : (
        <div>
          <small>Field notes / AlbumDays</small>
          <h2>A tip a day.</h2>
        </div>
      )}
    </section>
  );
}
function utc(t: number) {
  return new Date(t).toISOString().slice(0, 10).replaceAll("-", "");
}
export function Reminder() {
  const [date, pick] = useState("");
  function calendar() {
    const t = Date.parse(date + "T00:00:00Z");
    if (!Number.isFinite(t) || date.length !== 10) return;
    const ics = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "CALSCALE:GREGORIAN",
      "PRODID:-//AlbumDays//Field guide//EN",
      ...[
        [-3, "Check your photo sign and guest link"],
        [1, "Review the photos and thank your guests"],
        [7, "Check your original files and backup"],
      ].flatMap(([n, title]) => [
        "BEGIN:VEVENT",
        "UID:field-" + date + "-" + n + "@albumdays",
        "DTSTAMP:" +
          new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, ""),
        "DTSTART;VALUE=DATE:" + utc(t + Number(n) * 86400000),
        "DTEND;VALUE=DATE:" + utc(t + (Number(n) + 1) * 86400000),
        "SUMMARY:" + title,
        "TRANSP:TRANSPARENT",
        "END:VEVENT",
      ]),
      "END:VCALENDAR",
      "",
    ].join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([ics], { type: "text/calendar;charset=utf-8" }),
    );
    a.download = "AlbumDays-reminders.ics";
    a.click();
    signal("calendar");
    setTimeout(() => URL.revokeObjectURL(a.href), 20000);
  }
  return (
    <section className="jDaily">
      <div>
        <small>On your calendar</small>
        <h2>Remember the handoff.</h2>
        <p>
          Three all-day entries. Check the sign three days before, review the
          next morning and back up a week later. Your date stays on this device.
        </p>
      </div>
      <div className="jInputs">
        <label>
          Event date
          <input
            value={date}
            min="2000-01-01"
            max="2099-12-23"
            type="date"
            onChange={(e) => pick(e.target.value)}
          />
        </label>
        <button
          className="pill outline"
          disabled={!date || date < "2000-01-01" || date > "2099-12-23"}
          onClick={calendar}
        >
          <CalendarPlus /> Save calendar file
        </button>
      </div>
    </section>
  );
}
