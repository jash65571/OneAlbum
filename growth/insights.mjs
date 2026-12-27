// Dates are UTC days. Partial launch and current days never drive comparisons.
const firstFullDay = Math.floor(Date.parse("2026-12-27") / 86400000) + 1;
const date = (n) => new Date(n * 86400000).toISOString().slice(0, 10);
const tools = [
  "sign",
  "template",
  "measure",
  "copy",
  "proof",
  "calendar",
  "kit",
];
function counts(rows) {
  const by = (key) =>
    rows.filter((r) => r.action === key).reduce((n, r) => n + r.total, 0);
  return {
    views: by("visit"),
    starts: by("start"),
    created: by("created"),
    resources: tools.reduce((n, k) => n + by(k), 0),
    shared: by("recommend"),
    plays: by("play"),
    ended: by("finish"),
  };
}
export function trends(totals) {
  if (!totals?.daily) return null;
  const t = totals.day;
  const get = (end, n) => {
    const start = end - n + 1;
    const days = totals.daily.filter(
      (row) => row.stamp >= start && row.stamp <= end,
    );
    const saturated = totals.budgets.filter(
      (r) => r.stamp >= start && r.stamp <= end && r.used >= 4000,
    ).length;
    return {
      from: date(start),
      to: date(end),
      complete: start >= firstFullDay && end < t,
      saturated,
      ...counts(days),
    };
  };
  const comparisons = [7, 28].map((n) => {
    const a = get(t - 1, n),
      b = get(t - n - 1, n);
    const usable =
      a.complete &&
      b.complete &&
      !a.saturated &&
      !b.saturated &&
      Math.min(a.views, b.views) >= 50;
    return {
      days: n,
      current: a,
      previous: b,
      usable,
      change: usable ? Math.round((100 * (a.views - b.views)) / b.views) : null,
      alert: usable && a.views < 0.65 * b.views,
    };
  });
  const days = Array.from(
    { length: Math.min(57, Math.max(0, t - firstFullDay + 2)) },
    (_, i) => get(t - i, 1),
  );
  return {
    comparisons,
    days,
    asOf: date(t),
    usage: totals.budgets.find((x) => x.stamp === t)?.used ?? 0,
  };
}
export function checks({ series, byPage, signals, inspection }, trend) {
  const alerts = [];
  if (!trend)
    alerts.push(
      "No current counter export. Refresh the private report before making a decision.",
    );
  if (trend?.usage >= 3200)
    alerts.push(
      "At least 80% of today’s anonymous event budget is used. Expect undercounting. Check traffic before promoting.",
    );
  for (const c of trend?.comparisons ?? []) {
    if (c.current.saturated || c.previous.saturated)
      alerts.push(
        c.days + " day window includes capped data. Comparison withheld.",
      );
    if (c.alert)
      alerts.push(
        c.days +
          " day visits fell by more than 35%. Check availability, search coverage and campaign timing.",
      );
  }
  for (const r of inspection)
    if (r.verdict === "FAIL")
      alerts.push("Inspect index coverage for " + r.inspectionUrl);
  for (const r of byPage)
    if (r.views >= 50 && r.starts >= 15 && r.created === 0)
      alerts.push(
        "Test album creation on " +
          (r.key || "Home") +
          ". Starts are present but completions are missing.",
      );
  if (signals.length)
    alerts.push(
      "Compare page intent with queries in the search review section. Verify changes against the next full period.",
    );
  if (series.some((s) => s.provider.some((p) => /fail|error/i.test(p.status))))
    alerts.push(
      "A provider reported a failed post. Review it at the provider before changing the receipt.",
    );
  return alerts;
}
