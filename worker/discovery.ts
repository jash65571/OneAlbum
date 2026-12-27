import { Hono } from "hono";
import { z } from "zod";
import { check, sql, type Bindings } from "./common";
import sites from "../growth/pages.json";
import sources from "../growth/sources.json";
import campaign from "../growth/campaign.json";
import { due } from "../growth/editions.mjs";
const day = 86400000;
export const discovery = new Hono<Bindings>();
const entry = z.strictObject({
  page: z.enum(sites),
  source: z.enum(sources),
  action: z.enum([
    "visit",
    "start",
    "created",
    "proof",
    "calendar",
    "kit",
    "play",
    "finish",
    "sign",
    "measure",
    "template",
    "copy",
    "recommend",
  ]),
  day: z.number().int().min(0).max(30),
});
discovery.post("/api/pulse", async (c) => {
  check(
    !c.req.header("Cookie") &&
      !c.req.header("Authorization") &&
      c.req.header("Content-Type") === "application/json" &&
      Number(c.req.header("Content-Length")) <= 195 &&
      !new URL(c.req.url).search,
  );
  if (c.req.header("DNT") === "1" || c.req.header("Sec-GPC") === "1")
    return c.body(null, 204);
  const v = entry.parse(await c.req.json().catch(() => null));
  check(
    !v.day ||
      (campaign.posts[v.day - 1]?.slug === v.page.slice(7) &&
        v.page.startsWith("guides/")),
  );
  const allowed: Record<string, string[]> = {
    sign: ["photo-qr-sign"],
    copy: ["guest-photo-wording", "partners"],
    template: ["event-printables", "partners"],
    measure: ["event-photo-storage"],
  };
  allowed.proof = ["qr-code-checker"];
  allowed.calendar = ["event-printables"];
  allowed.kit = ["partners"];
  if (v.action === "play" || v.action === "finish")
    check(
      campaign.posts.some(
        (p) =>
          p.format === "reel" &&
          (v.page === "guides/" + p.slug || v.page === "watch/" + p.slug),
      ),
    );
  if (allowed[v.action])
    check(
      allowed[v.action].includes(v.page.slice(7)) &&
        v.page.startsWith("guides/"),
    );
  if (v.action === "recommend")
    check(v.page === "guides" || v.page.startsWith("guides/"));
  if (!(await c.env.PUBLIC_GUARD.limit({ key: "anonymous-total" })).success)
    return c.body(null, 204);
  await sql(
    c.env,
    "INSERT INTO outreach(stamp,page,action,source,edition) VALUES(?,?,?,?,?) ON CONFLICT(stamp,page,action,source,edition) DO UPDATE SET total=total+1",
    Math.floor(Date.now() / day),
    v.page,
    v.action,
    v.source,
    v.day,
  ).run();
  return c.body(null, 204);
});
export async function trimSignals(env: Env) {
  const cutoff = Math.floor(Date.now() / day) - 89;
  await sql(
    env,
    "DELETE FROM outreach WHERE (stamp,page,action,source,edition) IN (SELECT stamp,page,action,source,edition FROM outreach WHERE stamp<? LIMIT 250)",
    cutoff,
  ).run();
  await sql(env, "DELETE FROM outreach_budget WHERE stamp<?", cutoff).run();
  return 0;
}
const escape = (s: string) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
discovery.get("/field-notes.xml", (c) => {
  const home = escape(c.env.ORIGIN) + "/OneAlbum/guides/";
  const notes = due()
    .reverse()
    .map(
      (p) =>
        "<item><title>" +
        escape(p.title) +
        "</title><description>" +
        escape(p.text) +
        "</description><pubDate>" +
        new Date(p.at).toUTCString() +
        '</pubDate><guid isPermaLink="false">' +
        p.id +
        "</guid><link>" +
        home +
        escape(p.link) +
        "</link></item>",
    );
  return c.body(
    '<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>AlbumDays field notes</title><link>' +
      home +
      "</link><description>Thirty daily tips followed by weekly field notes on collecting and keeping event photos.</description><language>en</language>" +
      notes.join("") +
      "</channel></rss>",
    200,
    {
      "Content-Type": "application/rss+xml; charset=utf-8",
      "Cache-Control": "public, max-age=900",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    },
  );
});
