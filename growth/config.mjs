import assert from "node:assert/strict";
import fs from "node:fs";
import { randomUUID, createHash } from "node:crypto";
import sites from "./pages.json" with { type: "json" };
import guides from "./guides.json" with { type: "json" };
import plan from "./campaign.json" with { type: "json" };
export { sites, guides, plan };
export const origin =
  process.env.NEXT_PUBLIC_CLOUD_ORIGIN ||
  "https://albumdays.jash65571.workers.dev";
assert(
  /^https:\/\/[a-z0-9.-]+$/.test(origin) && new URL(origin).origin === origin,
);
export const root = origin + "/OneAlbum/";
export const indexKey = "352d7baaac8b3978ee81dce6b5335158";
export const hash = (data) => createHash("sha256").update(data).digest("hex");
export const day = (at = Date.now()) =>
  Math.floor((at - Date.parse(plan.start)) / 86400000) + 1;
export const link = (slug, via, n) =>
  root + "guides/" + slug + "/?via=" + via + "&day=" + n;
export const paths = sites.map((s) => root + (s ? s + "/" : ""));
export function atomic(file, data) {
  const temp = file + "." + randomUUID() + ".tmp";
  fs.writeFileSync(temp, data, { flag: "wx", flush: true, mode: 0o600 });
  try {
    fs.renameSync(temp, file);
  } catch (error) {
    fs.rmSync(temp, { force: true });
    throw error;
  }
}
export function recent(record, ttl = 864000000, at = Date.now()) {
  if (typeof record?.at !== "string") return false;
  const age = at - Date.parse(record.at);
  return record?.root === root && Number.isFinite(age) && age >= 0 && age < ttl;
}
export const privateFile = (name, data) => {
  fs.mkdirSync(".growth", { recursive: true });
  atomic(
    ".growth/" + name + ".json",
    JSON.stringify({ ...data, root }, null, 2),
  );
};
export function validate() {
  const ids = new Set();
  assert.equal(sites.length, new Set(sites).size);
  assert.equal(plan.posts.length, 30);
  assert(Date.parse(plan.start) > 0);
  assert.equal(new Set(guides.map((g) => g.slug)).size, guides.length);
  for (const g of guides) {
    assert(/^[a-z0-9-]+$/.test(g.slug) && sites.includes("guides/" + g.slug));
    assert(
      g.body.length >= 3 &&
        g.lead.length > 60 &&
        g.related.every((i) => guides[i] && guides[i].slug !== g.slug),
    );
    for (const b of g.body)
      if (b[2])
        assert(
          ["support.google.com", "guestpix.com", "weduploader.com"].includes(
            new URL(b[2]).hostname,
          ) && b[2].startsWith("https:"),
        );
  }
  plan.posts.forEach(({ title, slug, text, day, format }, i) => {
    assert(day === i + 1 && guides.some((g) => g.slug === slug));
    assert(["reel", "letter", "card", "note"].includes(format));
    assert(
      text.length > 55 &&
        text.length < 255 &&
        !ids.has(text) &&
        !ids.has(title),
    );
    assert(!/https?:|[<>@#]|[\r\n]/.test(title + text));
    ids.add(text);
    ids.add(title);
  });
  assert(
    !/\u2014|\b(unlimited|guaranteed|cheapest|lorem ipsum)\b|#\d\w{8,}|\/guest\/|\/library\//i.test(
      JSON.stringify([guides, plan]),
    ),
  );
  assert(
    !sites.some(
      (p) =>
        p.includes("?") ||
        p.includes("#") ||
        /^(?:api|guest|library|admin)(?:\/|$)/.test(p),
    ),
  );
}
export async function request(url, options = {}) {
  let r;
  try {
    r = await fetch(url, {
      redirect: "error",
      signal: AbortSignal.timeout(20000),
      ...options,
    });
  } catch {
    throw Error("Connection failed at " + new URL(url).hostname);
  }
  if (!r.ok)
    throw Error(new URL(url).hostname + " returned status " + r.status);
  return r;
}
