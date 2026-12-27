import {
  plan,
  validate,
  origin,
  hash,
  day,
  root,
  request,
  link,
  privateFile,
} from "./config.mjs";
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import assert from "node:assert/strict";
import { resolve, relative, isAbsolute } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { pathToFileURL } from "node:url";
const esc = (v) =>
  v
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const id = (v) => typeof v === "string" && /^[a-z0-9_-]{6,96}$/i.test(v);
const proof = (receipt, data) =>
  writeFileSync(receipt, JSON.stringify(data), { mode: 0o600 });
const read = (path) => JSON.parse(readFileSync(path, "utf8"));
export const networks = [
  "instagram",
  "facebook",
  "linkedin",
  "bluesky",
  "threads",
  "youtube",
  "tiktok",
  "pinterest",
  "mastodon",
];
export function compile(p, d) {
  const video = p.format === "reel";
  const file = String(p.day).padStart(2, "0") + (video ? ".mp4" : ".jpg");
  const url = root + "field/notes/" + file;
  const assetHash = hash(readFileSync("public/field/notes/" + file));
  const dest = link(
    p.slug,
    d.service === "email" ? "newsletter" : "social",
    p.day,
  );
  const service = d.service;
  if (service === "email") {
    if (p.format !== "letter") return;
    assert(
      id(d.segment) &&
        /^[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(d.from) &&
        d.address?.length >= 16 &&
        !/[<>\r\n]/.test(d.address),
    );
    assert(
      d.confirmedOptInOnly === true &&
        d.verifiedSender === true &&
        d.noOverages === true,
    );
    const started = p.day - 7;
    const pieces = plan.posts
      .slice(started, p.day)
      .filter((_, i) => [0, 3, 6].includes(i))
      .map(
        (item) =>
          "<h2>" +
          esc(item.title) +
          "</h2><p>" +
          esc(item.text) +
          '</p><p><a href="' +
          esc(link(item.slug, "newsletter", item.day)) +
          '">Open the ' +
          esc(item.title.toLowerCase()) +
          " guide</a></p>",
      )
      .join("");
    const html =
      '<main style="max-width:560px;margin:auto;font:17px/1.55 Arial,sans-serif;color:#242423"><b>AlbumDays / Field notes</b><p>Three practical ideas for this week.</p>' +
      pieces +
      '<hr><p>You opted in to AlbumDays event tips. This newsletter promotes AlbumDays. <a href="{{{RESEND_UNSUBSCRIBE_URL}}}">Unsubscribe</a></p><p>' +
      esc(d.address) +
      "</p></main>";
    return {
      dest,
      service,
      input: {
        segment_id: d.segment,
        from: "AlbumDays <" + d.from + ">",
        subject: "AlbumDays field notes / " + p.title,
        html,
        send: false,
      },
    };
  }
  assert(
    networks.includes(service) &&
      id(d.channel) &&
      id(d.org) &&
      typeof d.name === "string" &&
      d.name.length > 0,
  );
  if (
    p.format === "letter" ||
    (["youtube", "tiktok"].includes(service) && !video)
  )
    return;
  const metadata = {};
  if (service === "instagram")
    metadata.instagram = {
      type: video ? "reel" : "post",
      shouldShareToFeed: true,
      isAiGenerated: true,
    };
  if (service === "youtube")
    metadata.youtube = {
      type: "short",
      title: p.title + " | AlbumDays",
      privacy: "public",
      madeForKids: false,
      isAiGenerated: true,
    };
  if (service === "tiktok")
    metadata.tiktok = {
      isAiGenerated: true,
      isBrandOrganic: true,
      isBrandedContent: false,
      title: p.title,
    };
  if (service === "pinterest") {
    assert(id(d.board));
    metadata.pinterest = { title: p.title, url: dest, boardServiceId: d.board };
  }
  const text = p.text + "\n\n" + dest;
  assert(
    text.length <= 300,
    "Shorten the campaign copy before approving this channel",
  );
  const assets = video
    ? [{ video: { url } }]
    : [
        {
          image: {
            url,
            metadata: {
              altText: "AlbumDays field note. " + p.title + ". " + p.text,
            },
          },
        },
      ];
  return {
    dest,
    service,
    assetHash,
    url,
    input: {
      text,
      assets,
      channelId: d.channel,
      mode: "addToQueue",
      schedulingType: "automatic",
      aiAssisted: true,
      ...(Object.keys(metadata).length ? { metadata } : {}),
    },
  };
}
export function bundle(targets) {
  validate();
  assert(Array.isArray(targets) && targets.length > 0 && targets.length <= 4);
  assert(targets.filter((x) => x.service !== "email").length <= 3);
  assert(
    new Set(targets.map((d) => d.channel || d.service)).size === targets.length,
  );
  const rows = [];
  for (const [i, target] of targets.entries()) {
    assert(
      Array.isArray(target.days) &&
        target.days.length > 0 &&
        target.days.every((n) => Number.isInteger(n) && n >= 1 && n <= 30),
    );
    for (const p of plan.posts.filter((p) => target.days.includes(p.day))) {
      const data = compile(p, target);
      assert(data, "Unsupported day for this channel");
      rows.push({ day: p.day, i, ...data });
    }
  }
  const digest = hash(
    JSON.stringify({ start: plan.start, origin, targets, rows }),
  );
  return { digest, rows };
}
const graph = async (query, variables) => {
  const key = process.env.BUFFER_API_KEY;
  assert(key, "Buffer API key absent");
  const r = await request("https://api.buffer.com", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + key,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ query, variables }),
  });
  const { errors, data } = await r.json();
  assert(!errors && data, "Buffer rejected the operation");
  return data;
};
const mail = async (path, data) => {
  const key = process.env.RESEND_API_KEY;
  assert(key, "Resend key absent");
  const r = await request("https://api.resend.com/" + path, {
    headers: {
      Authorization: "Bearer " + key,
      "Content-Type": "application/json",
    },
    ...(data ? { method: "POST", body: JSON.stringify(data) } : {}),
  });
  return r.json();
};
async function verify(row, target) {
  const published = await request(row.dest, { method: "HEAD" });
  assert(published.headers.get("content-type")?.includes("text/html"));
  if (row.service === "email") {
    const u = await mail("usage");
    const n = u.contacts?.used;
    assert(Number.isInteger(n) && n > 0 && n <= 50 && n <= u.contacts.limit);
    for (const [period, cap] of [
      ["daily", 100],
      ["monthly", 3000],
    ]) {
      const q = u.emails[period];
      assert(
        Number.isInteger(q.limit) &&
          Number.isInteger(q.used) &&
          q.limit <= cap &&
          q.used + n <= q.limit,
        "Quota not verified",
      );
    }
    return;
  }
  const r = await request(row.url);
  assert.equal(hash(Buffer.from(await r.arrayBuffer())), row.assetHash);
  const { channel } = await graph(
    "query Check($input: ChannelInput!) {channel(input:$input){id name service organizationId isDisconnected isLocked isQueuePaused}}",
    { input: { id: target.channel } },
  );
  assert(
    channel &&
      channel.id === target.channel &&
      channel.name === target.name &&
      channel.organizationId === target.org &&
      channel.service === target.service &&
      !channel.isDisconnected &&
      !channel.isLocked &&
      !channel.isQueuePaused,
    "Channel unavailable or changed",
  );
}
export async function dispatch(row, target, dir, send) {
  const key = hash(
    plan.start + "/" + row.day + "/" + (target.channel || "email"),
  );
  const lock = dir + "/" + key + ".json";
  if (existsSync(lock)) {
    assert(
      read(lock).status === "accepted",
      "Uncertain previous attempt. Reconcile at provider before proceeding.",
    );
    return false;
  }
  writeFileSync(lock, JSON.stringify({ status: "pending", day: row.day }), {
    flag: "wx",
    mode: 0o600,
  });
  const receipt = await send();
  assert(id(receipt));
  proof(lock, {
    status: "accepted",
    day: row.day,
    id: receipt,
    service: row.service,
  });
  return true;
}
async function send(row) {
  if (row.service === "email") {
    const draft = await mail("broadcasts", row.input);
    assert(id(draft.id));
    await wait(1100);
    const result = await mail("broadcasts/" + draft.id + "/send", {});
    assert.equal(result.id, draft.id);
    return draft.id;
  }
  const { createPost } = await graph(
    "mutation Schedule($input: CreatePostInput!) { createPost(input:$input) { ... on PostActionSuccess { post { id } } ... on MutationError { message } } }",
    { input: row.input },
  );
  return createPost.post?.id;
}
async function main() {
  const path = process.env.ALBUMDAYS_RELEASE_FILE;
  assert(
    path && isAbsolute(path) && relative(process.cwd(), path).startsWith(".."),
    "No private release file. External distribution locked.",
  );
  const release = read(path);
  const { digest, rows } = bundle(release.destinations);
  if (process.argv.includes("--review")) {
    privateFile("review", { digest, rows });
    console.log("Private review saved. No provider called.");
    return;
  }
  assert(
    release.origin === origin &&
      release.approvedDigest === digest &&
      release.noPaidServices === true &&
      !process.env.CI &&
      release.paused === false,
    "Delivery locked",
  );
  const dir = resolve(path, "..", "albumdays-receipts");
  mkdirSync(dir, { recursive: true });
  if (process.argv.includes("--metrics")) {
    const results = [];
    for (const row of rows) {
      if (row.service === "email") continue;
      const lock =
        dir +
        "/" +
        hash(plan.start + "/" + row.day + "/" + row.input.channelId) +
        ".json";
      if (!existsSync(lock)) continue;
      const r = read(lock);
      if (!id(r.id)) continue;
      const { post } = await graph(
        "query Result($input: PostInput!){post(input:$input){channelId status metrics { type value unit }}}",
        { input: { id: r.id } },
      );
      assert.equal(post.channelId, row.input.channelId);
      results.push({
        day: row.day,
        service: row.service,
        status: post.status,
        metrics: post.metrics,
      });
      await wait(1100);
    }
    privateFile("performance", { at: new Date().toISOString(), results });
    return;
  }
  assert(process.argv.includes("--today"));
  const now = day();
  const pending = rows.filter((r) => r.day === now);
  if (pending.length) {
    const health = await (
      await request(origin + "/api/health", { headers: { "X-AlbumDays": "1" } })
    ).json();
    assert(health.ok === true);
  }
  for (const row of pending) {
    const target = release.destinations[row.i];
    await verify(row, target);
    if (await dispatch(row, target, dir, () => send(row)))
      console.log("Accepted by provider", row.service, row.day);
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await main();
