import { cloud, base } from "./data";
import campaign from "../growth/campaign.json";
import pages from "../growth/pages.json";
import sources from "../growth/sources.json";
type Action =
  | "visit"
  | "start"
  | "created"
  | "proof"
  | "calendar"
  | "kit"
  | "play"
  | "finish"
  | "sign"
  | "measure"
  | "template"
  | "copy"
  | "recommend";
export function signal(action: Action) {
  if (
    !cloud ||
    typeof window === "undefined" ||
    navigator.doNotTrack === "1" ||
    ("globalPrivacyControl" in navigator && navigator.globalPrivacyControl) ||
    document.visibilityState !== "visible"
  )
    return;
  const path = location.pathname;
  if (!path.startsWith(base + "/")) return;
  const page = path.slice(base.length + 1).replace(/\/$/, "");
  if (
    !pages.includes(page) ||
    !["", "#worktable", "#tools", "#notes", "#how", "#faq"].includes(
      location.hash,
    )
  )
    return;
  const params = new URLSearchParams(location.search);
  if ([...params.keys()].some((k) => k !== "via" && k !== "day")) return;
  let source = params.get("via") || "direct";
  if (!sources.includes(source)) source = "direct";
  if (
    source === "direct" &&
    /^https:\/\/(?:www\.)?(?:google\.[a-z.]{2,9}|bing\.com|duckduckgo\.com)\//i.test(
      document.referrer,
    )
  )
    source = "search";
  const raw = params.get("day");
  if (params.getAll("via").length > 1 || params.getAll("day").length > 1)
    return;
  const day = Number(raw);
  if (
    raw !== null &&
    (!/^[1-9][0-9]?$/.test(raw) ||
      !campaign.posts[day - 1] ||
      "guides/" + campaign.posts[day - 1].slug !== page)
  )
    return;
  void fetch("/api/pulse", {
    method: "POST",
    headers: { "X-AlbumDays": "1", "Content-Type": "application/json" },
    body: JSON.stringify({
      page,
      action,
      source,
      day: Number.isInteger(day) && day > 0 && day <= 30 ? day : 0,
    }),
    credentials: "omit",
    referrerPolicy: "no-referrer",
    keepalive: true,
  }).catch(() => {});
}
