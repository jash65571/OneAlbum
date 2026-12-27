"use client";
import { useEffect, useState } from "react";
import { ArrowUpRight, CalendarPlus } from "lucide-react";
import Link from "next/link";
import plan from "../growth/campaign.json";

export function DailyNote() {
  const [d, day] = useState(0);
  useEffect(() => {
    const show = () =>
      day(Math.floor((Date.now() - Date.parse(plan.start)) / 86400000) + 1);
    show();
    const handle = setInterval(show, 60000);
    return () => clearInterval(handle);
  }, []);
  const item = plan.posts[Math.min(plan.posts.length, d) - 1];
  return (
    <section className="jDaily" aria-label="Field notes">
      {item ? (
        <>
          <div>
            <small>
              Field notes / {String(item.day).padStart(2, "0")} of 30
            </small>
            <h2>{item.title}</h2>
          </div>
          <div>
            <p>{item.text}</p>
            <Link
              href={"/guides/" + item.slug + "/?via=feed&day=" + item.day}
              className="row underline"
            >
              Open the guide <ArrowUpRight />
            </Link>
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
