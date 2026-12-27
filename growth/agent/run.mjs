// CPU-only semantic retrieval and extractive editing. Never send a prompt or a file to a model API.
import * as ort from "onnxruntime-web";
import { Tokenizer } from "@huggingface/tokenizers";
import { createHash } from "node:crypto";
import fs from "node:fs";
import assert from "node:assert/strict";
import guides from "../guides.json" with { type: "json" };
import { recent, root, privateFile } from "../config.mjs";
import { issues } from "../editions.mjs";
import seeds from "../topics.json" with { type: "json" };
const base = ".growth/model/";
fs.mkdirSync(base, { recursive: true });
const sha = "751bff37182d3f1213fa05d7196b954e230abad9";
async function load(file, digest) {
  const path = base + file.split("/").pop();
  let data;
  if (fs.existsSync(path)) data = fs.readFileSync(path);
  else {
    const r = await fetch(
      "https://huggingface.co/Xenova/all-MiniLM-L6-v2/resolve/" +
        sha +
        "/" +
        file,
      { signal: AbortSignal.timeout(90000) },
    );
    if (!r.ok) throw Error("Model download failed");
    data = Buffer.from(await r.arrayBuffer());
  }
  assert.equal(createHash("sha256").update(data).digest("hex"), digest);
  if (!fs.existsSync(path)) fs.writeFileSync(path, data);
  return file.endsWith("json") ? JSON.parse(data) : new Uint8Array(data);
}
const tok = new Tokenizer(
  await load(
    "tokenizer.json",
    "da0e79933b9ed51798a3ae27893d3c5fa4a201126cef75586296df9b4d2c62a0",
  ),
  await load(
    "tokenizer_config.json",
    "9261e7d79b44c8195c1cada2b453e55b00aeb81e907a6664974b4d7776172ab3",
  ),
);
ort.env.wasm.numThreads = 1;
const session = await ort.InferenceSession.create(
  await load(
    "onnx/model_quantized.onnx",
    "afdb6f1a0e45b715d0bb9b11772f032c399babd23bfc31fed1c170afc848bdb1",
  ),
  { executionProviders: ["wasm"] },
);
const memo = new Map();
async function vec(s) {
  if (memo.has(s)) return memo.get(s);
  const ids = tok.encode(s).ids.slice(0, 192);
  const input = Object.fromEntries(
    session.inputNames.map((n) => [
      n,
      new ort.Tensor(
        "int64",
        BigInt64Array.from(ids, (x) =>
          BigInt(n === "input_ids" ? x : n === "attention_mask" ? 1 : 0),
        ),
        [1, ids.length],
      ),
    ]),
  );
  const result = (await session.run(input))[session.outputNames[0]];
  assert.equal(result.dims.at(-1), 384);
  const a = new Float32Array(384);
  for (let i = 0; i < result.data.length; i++) a[i % 384] += result.data[i];
  const norm = Math.hypot(...a);
  assert(norm > 0);
  const v = a.map((x) => x / norm);
  memo.set(s, v);
  return v;
}
const score = (a, b) => a.reduce((sum, x, i) => sum + x * b[i], 0);
const options = [];
for (const g of guides.filter((g) => g.lang === "en")) {
  const blocks = [];
  for (const [heading, copy] of g.body)
    blocks.push({ heading, copy, key: await vec(heading + " " + copy) });
  options.push({ g, blocks, key: await vec(g.seo + ". " + g.description) });
}
const read = (file) =>
  fs.existsSync(".growth/" + file + ".json")
    ? JSON.parse(fs.readFileSync(".growth/" + file + ".json", "utf8"))
    : null;
// Read only already aggregated provider reports. Never export raw search queries to drafts.
const fresh = (n) => {
  const r = read(n);
  return recent(r) ? r : null;
};
const metrics = fresh("search"),
  actions = fresh("totals")?.rows ?? [];
const counts = new Map();
for (const r of actions) {
  if (!r.page?.startsWith("guides/") || !Number.isFinite(r.total)) continue;
  const key = r.page.slice(7);
  const n = counts.get(key) ?? { views: 0, actions: 0 };
  if (r.action === "visit") n.views += r.total;
  if (
    [
      "template",
      "sign",
      "recommend",
      "created",
      "copy",
      "measure",
      "proof",
      "kit",
      "calendar",
    ].includes(r.action)
  )
    n.actions += r.total;
  counts.set(key, n);
}
// Work from the next two approved issues, never a client album.
const next = issues.filter((i) => i.at > Date.now()).slice(0, 2);
const leads = [
  ...next.map((i) => ({
    keyword: i.title + " " + i.text,
    priority: 15,
    source: "upcoming edition",
  })),
  ...(read("research") || seeds).map((q) => ({
    keyword: q.keyword,
    priority: q.volume ? (q.weight * q.volume) / Math.max(q.sd, 1) : q.weight,
    source: "US seed",
  })),
  ...(metrics?.queries ?? [])
    .filter((r) => r.impressions >= 10)
    .slice(0, 40)
    .map((r) => ({
      keyword: r.query,
      priority:
        Math.log2(r.impressions + 1) * 3 * (1 - r.clicks / r.impressions),
      source: "webmaster report",
    })),
];
const ranked = [];
for (const item of leads) {
  const v = await vec(item.keyword);
  const match = options
    .map((o) => ({ ...o, fit: score(o.key, v) }))
    .sort((a, b) => b.fit - a.fit)[0];
  if (match.fit < 0.3) continue;
  const { g, blocks, fit } = match;
  const best = blocks
    .slice()
    .sort((a, b) => score(b.key, v) - score(a.key, v))[0];
  const n = counts.get(g.slug);
  // Counts are actions, never unique people or a stitched funnel. Bound their influence.
  const factor = n?.views >= 50 ? 1 + Math.min(0.25, n.actions / n.views) : 1;
  ranked.push({
    opportunity:
      item.source !== "webmaster report"
        ? item.keyword
        : "Aggregated search opportunity",
    source: item.source,
    guide: g.slug,
    fit: +fit.toFixed(3),
    priority: +(item.priority * fit * factor).toFixed(2),
    task: fit < 0.48 ? "Review topic gap" : "Review existing answer",
    draft: best.heading + ". " + best.copy,
    sourceHeading: best.heading,
  });
}
ranked.sort((a, b) => b.priority - a.priority);
const drafts = ranked
  .filter((r, i) => ranked.findIndex((q) => q.draft === r.draft) === i)
  .slice(0, 8);
for (const d of drafts)
  assert(
    guides
      .find((g) => g.slug === d.guide)
      .body.some(([h, s]) => d.draft === h + ". " + s),
  );
const duplicate = [];
for (const [i, a] of issues.entries())
  for (const b of issues.slice(i + 1))
    if (score(await vec(a.text), await vec(b.text)) > 0.87)
      duplicate.push([a.id, b.id]);
const report = {
  at: new Date().toISOString(),
  method: "MiniLM L6 v2, extractive drafts only. Human release required.",
  seedDate: "2026-12-27",
  seedReviewDue: Date.now() > Date.parse("2027-03-27"),
  next: next.map((p) => ({
    id: p.id,
    publish: new Date(p.at).toISOString(),
    title: p.title,
    page: root + "guides/" + p.slug + "/",
  })),
  topics: ranked,
  review: drafts,
  reviewOverlap: duplicate,
  measuredPages: counts.size,
  searchRows: metrics?.queries?.length ?? 0,
};
privateFile("opportunities", report);
await session.release();
console.log(
  ranked.length +
    " opportunities, " +
    drafts.length +
    " sourced drafts, " +
    duplicate.length +
    " potential overlaps. Review only.",
);
