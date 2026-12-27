import fs from "node:fs";
import { atomic } from "./config.mjs";
const escape = (v) =>
  String(v ?? "Unknown")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const sum = (records, field) => records.reduce((n, r) => n + r[field], 0);
const table = (items) =>
  '<div class="scroll"><table><thead><tr><th scope="col">Destination</th>' +
  ["Visits", "Starts", "Created", "Tools", "Shared", "Plays", "Ends"]
    .map((x) => "<th>" + x + "</th>")
    .join("") +
  "</tr></thead><tbody>" +
  items
    .map(
      (r) =>
        '<tr><th scope="row">' +
        escape(r.name || r.key || "Home") +
        "</th>" +
        ["views", "starts", "created", "resources", "shared", "plays", "ended"]
          .map((k) => "<td>" + escape(r[k] ?? "·") + "</td>")
          .join("") +
        "</tr>",
    )
    .join("") +
  "</tbody></table></div>";
export function dashboard(s) {
  const logo = fs
    .readFileSync(
      "public/brand/AlbumDays-Ultra-HD/svg/albumdays-logo-light-theme.svg",
    )
    .toString("base64");
  const trend = s.trends;
  const totals = ["views", "starts", "created", "resources"].map((k) =>
    s.counters ? sum(s.byPage, k) : null,
  );
  const dayMax = Math.max(1, ...(trend?.days || []).map((r) => r.views));
  const bars = (trend?.days || [])
    .slice(0, 29)
    .reverse()
    .map(
      (d) =>
        '<span title="' +
        d.from +
        " · " +
        d.views +
        ' visits" style="height:' +
        Math.max(1, (d.views / dayMax) * 100) +
        '%"></span>',
    )
    .join("");
  const charts = trend
    ? '<h2>Visits by UTC date</h2><div class="plot">' +
      bars +
      "</div><p>Latest " +
      Math.min(29, trend.days.length) +
      " dates through " +
      trend.asOf +
      ". Last date in progress. Peak " +
      Math.max(0, ...trend.days.slice(0, 29).map((d) => d.views)) +
      ". Today’s event budget " +
      trend.usage +
      " / 4,000.</p>" +
      trend.comparisons
        .map(
          (r) =>
            "<p><b>" +
            r.days +
            " complete days</b> · " +
            (r.usable
              ? r.current.views +
                " vs " +
                r.previous.views +
                " visits (" +
                r.change +
                "%)"
              : "Comparison withheld pending two full, uncapped windows with 50 visits each.") +
            "</p>",
        )
        .join("") +
      "<details><summary>Daily values</summary>" +
      table(trend.days.map((d) => ({ ...d, key: d.from }))) +
      "</details>"
    : "<p>Daily totals unavailable.</p>";
  const page =
    '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src &#39;none&#39;; img-src data:; style-src &#39;unsafe-inline&#39;; base-uri &#39;none&#39;; form-action &#39;none&#39;"><title>AlbumDays | Private growth review</title><style>body{margin:auto;padding:5vw;max-width:1080px;color:#242a28;background:#f8f7f2;font:16px/1.55 system-ui}img{width:165px}section{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(170px,100%),1fr));gap:12px}article{background:white;border-radius:14px;padding:20px}strong{font-size:35px;display:block}h1{font-size:clamp(38px,6vw,86px);letter-spacing:-.07em;line-height:1.04;font-weight:520;margin:.7em 0 .3em}h2,summary{font-size:24px;font-weight:540;letter-spacing:-.035em;margin:32px 0 12px}p{max-width:80ch}summary{cursor:pointer}.plot{height:108px;display:flex;align-items:end;gap:3px}.plot span{background:#336657;flex:1;border-radius:6px 6px 0 0}.scroll{overflow:auto}table{width:100%;font-variant-numeric:tabular-nums;border-collapse:collapse}td,th{text-align:right;padding:10px;border-bottom:1px solid #cdcdc5}th:first-child{text-align:left}small{display:block;color:#515c54;overflow-wrap:anywhere}.warn{padding:15px;background:#f9ead0}li{overflow-wrap:anywhere}</style><main><img alt="AlbumDays" src="data:image/svg+xml;base64,' +
    logo +
    '"><h1>Growth review</h1><small>Private · ' +
    escape(s.at) +
    " · 28 UTC dates including today</small><p>Grouped actions include repeats. No visitor identifiers or revenue attribution. Missing evidence stays unknown.</p><section>" +
    ["Visits", "Create starts", "Albums created", "Tool actions"]
      .map(
        (l, i) =>
          "<article>" +
          l +
          "<strong>" +
          escape(totals[i]) +
          "</strong></article>",
      )
      .join("") +
    "</section>" +
    s.alerts.map((v) => '<p class="warn">' + escape(v) + "</p>").join("") +
    charts +
    "<h2>Evidence</h2>" +
    Object.entries({
      "Public site": s.site,
      "Anonymous counts": s.counters,
      "Search providers": s.search,
      Distribution: s.distribution,
    })
      .map(
        ([k, v]) =>
          "<small>" +
          k +
          " · " +
          escape(v || "Unavailable or stale") +
          "</small>",
      )
      .join("") +
    "<h2>Review queue</h2>" +
    (s.signals.length
      ? "<ul>" +
        s.signals
          .map(
            (v) =>
              "<li>" +
              escape(v.page) +
              " · " +
              escape(v.provider) +
              " · " +
              escape(v.impressions) +
              " impressions</li>",
          )
          .join("") +
        "</ul>"
      : "<p>No verified search pages in the review band.</p>") +
    ["Public destinations", "Sources", "Campaign days"]
      .map(
        (label, i) =>
          "<details " +
          (i === 0 ? "open" : "") +
          "><summary>" +
          label +
          "</summary>" +
          table([s.byPage, s.channels, s.series][i]) +
          "</details>",
      )
      .join("") +
    "</main></html>";
  atomic(".growth/review.html", page);
}
