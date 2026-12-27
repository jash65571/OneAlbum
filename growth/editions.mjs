import plan from "./campaign.json" with { type: "json" };
import weekly from "./weekly.json" with { type: "json" };
const ms = 86400000;
const start = Date.parse(plan.start + "T00:00:00Z");
const firstWeek = start + plan.posts.length * ms;
export const issues = [
  ...plan.posts.map((p) => ({
    title: p.title,
    text: p.text,
    slug: p.slug,
    number: p.day,
    link: p.slug + "/?via=feed&day=" + p.day,
    at: start + (p.day - 1) * ms,
    id: "albumdays-" + plan.start + "-" + p.day,
    kind: "Day",
  })),
  ...weekly.map((p) => ({
    title: p.title,
    text: p.text,
    slug: p.slug,
    number: p.week,
    link: p.slug + "/?via=weekly",
    at: firstWeek + (p.week - 1) * ms * 7,
    id: "albumdays-" + plan.start + "-week-" + p.week,
    kind: "Week",
  })),
];
export const due = (now = Date.now()) => issues.filter((p) => p.at <= now);
export const featured = (now = Date.now()) => {
  const last = issues.at(-1);
  // Once the finite edition ends, label resurfaced advice as archive.
  // Never mint duplicate GUIDs or treat a catch-up as a new release.
  if (now < last.at + ms * 7) return due(now).at(-1);
  const week = Math.floor((now - firstWeek) / (ms * 7)) % weekly.length;
  return { ...issues[plan.posts.length + week], kind: "Archive" };
};
