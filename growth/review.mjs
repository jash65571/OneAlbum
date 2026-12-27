// Local, aggregate feedback. No public metrics endpoint or staff role.
import fs from "node:fs";
import { trends, checks } from "./insights.mjs";
import { dashboard } from "./dashboard.mjs";
import { recent, privateFile, plan, sites } from "./config.mjs";
const read = (n) => {
  const f = ".growth/" + n + ".json";
  if (!fs.existsSync(f)) return null;
  const r = JSON.parse(fs.readFileSync(f));
  return recent(r) ? r : null;
};
const counts = read("totals"),
  search = read("search"),
  social = read("performance");
const rows = counts?.rows ?? [];
const by = (column, key) => {
  const all = rows.filter((r) => r[column] === key);
  const sum = (action) =>
    counts
      ? all.filter((r) => r.action === action).reduce((n, r) => n + r.total, 0)
      : null;
  const views = sum("visit"),
    starts = sum("start"),
    created = sum("created");
  const resources = counts
    ? [
        "template",
        "sign",
        "copy",
        "measure",
        "proof",
        "kit",
        "calendar",
      ].reduce((n, k) => n + sum(k), 0)
    : null;
  return {
    key,
    views,
    starts,
    created,
    resources,
    shared: sum("recommend"),
    plays: sum("play"),
    ended: sum("finish"),
    review:
      views === null || views < 50
        ? "Wait for evidence"
        : starts >= 15 && created === 0
          ? "Test the create flow"
          : resources + starts === 0
            ? "Check search intent and tool visibility"
            : "Compare the next period",
  };
};
const byPage = sites
  .map((s) => by("page", s))
  .sort((a, b) => b.views - a.views);
const series = plan.posts.map((p) => ({
  ...by("edition", p.day),
  name: p.title,
  provider: (social?.results || [])
    .filter((r) => r.day === p.day)
    .map((r) => ({ service: r.service, status: r.status, metrics: r.metrics })),
}));
const channels = Array.from(new Set(rows.map((r) => r.source)))
  .sort()
  .map((s) => by("source", s));
const signals = (search?.pages ?? [])
  .filter((r) => r.impressions >= 100 && r.position >= 4 && r.position < 21)
  .sort((a, b) => b.impressions - a.impressions);
const audit = read("live-audit");
const state = {
  at: new Date().toISOString(),
  site: audit?.at ?? null,
  counters: counts?.at ?? null,
  search: search?.at ?? null,
  distribution: social?.at ?? null,
  trends: trends(counts),
  channels,
  series,
  byPage,
  signals,
  inspection: search?.inspection ?? [],
};
state.alerts = checks(state, state.trends);
dashboard(state);
privateFile("feedback", state);
const table = (items) =>
  [
    "| Item | Views | Starts | Created | Tool actions | Check |",
    "|---|---:|---:|---:|---:|---|",
    ...items.map(
      (r) =>
        "| " +
        [
          r.name || r.key || "Home",
          r.views,
          r.starts,
          r.created,
          r.resources,
          r.review,
        ]
          .map((s) => s ?? "unknown")
          .join(" | ") +
        " |",
    ),
  ].join("\n");
fs.writeFileSync(
  ".growth/feedback.md",
  [
    "# AlbumDays review",
    state.at,
    "Public page actions over 28 UTC dates include repeat activity. Counts are capped and unlinked. Never infer named or unique users from these events.",
    ...Object.entries({
      Crawl: state.site,
      Totals: state.counters,
      Webmasters: state.search,
      Distribution: state.distribution,
    }).map(([k, v]) => k + " / " + (v || "unavailable or stale")),
    ...state.alerts,
    "## Public destinations",
    table(byPage),
    "## Traffic sources",
    channels.length ? table(channels) : "No source data yet.",
    "## Editions",
    table(series),
    "## Search review",
    signals.length
      ? signals
          .map(
            (v) =>
              v.provider +
              " / " +
              v.page +
              " / " +
              v.impressions +
              " impressions / average position " +
              v.position,
          )
          .join("\n")
      : "No verified page in the review band.",
  ].join("\n\n"),
  { mode: 0o600 },
);
console.log(
  "Private review assembled. Sources with data",
  [counts, search, social].filter(Boolean).length,
);
