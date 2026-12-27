import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { plan, day, validate, paths, root, link } from "./config.mjs";
import { networks, bundle, compile, dispatch } from "./distribute.mjs";
const testChannel = {
  org: "org-12345",
  name: "offline-test-account",
  channel: "test-123456",
  board: "board-12345",
  days: [1, 6],
};
const email = {
  service: "email",
  segment: "test-123456",
  from: "editor@example.invalid",
  address: "Isolated contract check only",
  confirmedOptInOnly: true,
  noOverages: true,
  verifiedSender: true,
  days: [7, 14, 21, 28],
};
test("campaign is finite, factual and targets the public allowlist", () => {
  validate();
  const start = Date.parse(plan.start);
  for (let n = 0; n < 32; n++) assert.equal(day(start + 86400000 * (n - 1)), n);
  assert.equal(plan.posts.filter((p) => p.format === "reel").length, 6);
  for (const p of plan.posts)
    assert(paths.includes(link(p.slug, "feed", p.day).split("?")[0]));
});
test("all nine social configurations use public files and one allowlisted destination", () => {
  for (const service of networks) {
    const { rows } = bundle([{ ...testChannel, service }]);
    assert.equal(rows.length, 2);
    for (const r of rows) {
      assert(!r.input.text.includes("#"));
      assert(r.input.text.includes(root));
      assert(r.input.assets[0].video.url.endsWith(".mp4"));
    }
    if (!["youtube", "tiktok"].includes(service))
      for (const p of plan.posts.filter(
        (p) => p.format !== "letter" && p.format !== "reel",
      )) {
        const row = compile(p, { ...testChannel, service });
        assert(row.input.assets[0].image.metadata.altText.includes(p.title));
      }
  }
});
test("recipient, day and content-bound review. Consent and budget guards fail closed", () => {
  const d = { ...testChannel, service: "instagram" };
  const { digest } = bundle([d]);
  assert.notEqual(bundle([{ ...d, days: [1] }]).digest, digest);
  assert.notEqual(bundle([{ ...d, channel: "unapproved" }]).digest, digest);
  assert.throws(() => bundle([d, d]));
  assert.throws(() => bundle([{ ...email, confirmedOptInOnly: false }]));
  assert.throws(() => bundle([{ ...email, noOverages: false }]));
  assert.throws(() => bundle([{ ...d, service: "youtube", days: [2] }]));
  for (const { input } of bundle([email]).rows) {
    assert.equal(input.send, false);
    assert(input.html.includes("{{{RESEND_UNSUBSCRIBE_URL}}}"));
    assert(!input.html.includes("/guest/"));
    assert.equal(input.html.match(/via=newsletter/g).length, 3);
  }
});
test("connection loss or retries cannot silently duplicate a delivery", async () => {
  const dir = mkdtempSync(join(tmpdir(), "field-test-"));
  let count = 0;
  const accept = async () => {
    count++;
    return "local-response";
  };
  const d = { ...testChannel, service: "linkedin" };
  const [first, second] = bundle([d]).rows;
  await assert.rejects(
    dispatch(first, d, dir, async () => {
      throw Error("network interrupted");
    }),
  );
  await assert.rejects(dispatch(first, d, dir, accept));
  const results = await Promise.allSettled([
    dispatch(second, d, dir, accept),
    dispatch(second, d, dir, accept),
  ]);
  assert.equal(
    results.filter((x) => x.status === "fulfilled" && x.value).length,
    1,
  );
  assert.equal(await dispatch(second, d, dir, accept), false);
  assert.equal(count, 1);
});
test("no runtime secrets or approval means no external delivery", () => {
  for (const args of [
    ["growth/distribute.mjs", "--today"],
    ["growth/search.mjs", "--submit"],
  ]) {
    const r = spawnSync(process.execPath, args, { env: {}, encoding: "utf8" });
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /locked|credentials are required/i);
  }
});

import { due, featured, issues } from "./editions.mjs";
import { trends, checks } from "./insights.mjs";
import { recent, origin, hash, atomic, indexKey } from "./config.mjs";
import { assertPermitted, deliveryDay } from "./distribute.mjs";
import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  existsSync,
  cpSync,
} from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
test("All public editions progress in order with immutable identifiers and no replay as new posts", () => {
  assert.equal(issues.length, 82);
  for (const k of ["title", "id", "text", "at"])
    assert.equal(new Set(issues.map((p) => p[k])).size, 82);
  for (const [i, p] of issues.entries()) {
    assert.equal(due(p.at - 1).length, i);
    assert.equal(due(p.at).length, i + 1);
    assert.equal(featured(p.at).id, p.id);
    assert(paths.includes(root + "guides/" + p.slug + "/"));
    assert(p.link.startsWith(p.slug + "/?via="));
    assert(
      !/[<>@#\u2014]|https?:|\n|unlimited|guaranteed/i.test(
        p.title + " " + p.text,
      ),
    );
    if (i > 0)
      assert.equal(p.at - issues[i - 1].at, (i <= 30 ? 1 : 7) * 86400000);
  }
  assert.equal(featured(issues[0].at - 1), undefined);
  for (let w = 0; w < 156; w++) {
    const date = issues.at(-1).at + 604800000 * (1 + w);
    assert.equal(due(date).length, 82);
    assert.equal(featured(date).kind, "Archive");
    assert.equal(featured(date).id, issues[30 + (w % 52)].id);
  }
});
test("Campaign controls cannot carry across a new date, review, content edit or pause", () => {
  const targets = [{ ...testChannel, service: "instagram" }];
  const start = "2028-02-28",
    t = Date.parse(start);
  const approvedDigest = bundle(targets, start).digest;
  const release = {
    destinations: targets,
    start,
    origin,
    paused: false,
    noPaidServices: true,
    approvedDigest,
  };
  assert.notEqual(bundle(targets, "2028-02-29").digest, approvedDigest);
  assert.notEqual(
    bundle(targets, start, { page: "revised" }).digest,
    approvedDigest,
  );
  assert.throws(() => bundle(targets, "2028-02-30"));
  assert.throws(() => bundle([{ ...targets[0], days: [1, 1] }]));
  for (let i = 0; i < 30; i++) {
    const time = t + i * 86400000;
    assert.equal(deliveryDay(start, time), i + 1);
    assertPermitted(release, release, start, i + 1, time + 86399999);
    assert.throws(() =>
      assertPermitted(release, release, start, i + 1, time + 86400000),
    );
    for (const k of [
      { paused: true },
      { origin: "https://example.invalid" },
      { noPaidServices: false },
      { destinations: [] },
    ]) {
      assert.throws(() =>
        assertPermitted({ ...release, ...k }, release, start, i + 1, time),
      );
    }
  }
});
test("Feedback ignores stale, foreign, future, partial, capped and inadequate samples", () => {
  const at = Date.parse("2028-02-01T00:00:00Z");
  const day = at / 86400000;
  assert(recent({ at: new Date(at).toISOString(), root }, 100, at + 99));
  for (const entry of [
    { at: new Date(at).toISOString(), root: "other" },
    { at: new Date(at + 1).toISOString(), root },
    { at: new Date(at - 100).toISOString(), root },
  ])
    assert(!recent(entry, 100, at));
  assert.equal(trends(null), null);
  const readings = { day, daily: [], budgets: [] };
  assert(!trends(readings).comparisons[0].usable);
  readings.daily = Array.from({ length: 57 }, (_, i) => ({
    stamp: day - i,
    action: "visit",
    total: i === 0 ? 4000 : i > 7 ? 24 : 12,
  }));
  const a = trends(readings);
  assert.equal(a.comparisons[0].change, -50);
  assert(a.comparisons[0].alert);
  assert.equal(a.comparisons[0].current.views, 84);
  assert.equal(a.comparisons[1].usable, true);
  readings.budgets.push(
    { stamp: day - 1, used: 4000 },
    { stamp: day, used: 3200 },
  );
  const b = trends(readings);
  assert.equal(b.comparisons[0].change, null);
  assert(
    checks({ series: [], byPage: [], signals: [], inspection: [] }, b).length >=
      2,
  );
  assert(
    !trends({
      ...readings,
      day: Math.floor(Date.parse(plan.start) / 86400000) + 3,
    }).comparisons[0].current.complete,
  );
});
// Subprocess-level fixtures use isolated folders, dummy credentials and a closed
// transport. Production adapters never select this transport.
function runIsolated(which, mode, args = [], options = {}, directory) {
  const cwd = directory ?? mkdtempSync(join(tmpdir(), "albumdays-lab-"));
  const path = resolve("growth/" + which + ".mjs");
  const dir = join(cwd, ".growth");
  mkdirSync(dir, { recursive: true });
  const digests = Object.fromEntries(paths.map((p) => [p, hash(p)]));
  const audit = {
    at: new Date().toISOString(),
    root,
    live: true,
    publicPages: paths.length,
    digests,
  };
  if (!existsSync(join(dir, "live-audit.json")))
    atomic(join(dir, "live-audit.json"), JSON.stringify(audit));
  const source = `import {writeFileSync,readFileSync} from 'node:fs';
 import assert from 'node:assert/strict';
 const root=${JSON.stringify(root)}, paths=${JSON.stringify(paths)}, key=${JSON.stringify(indexKey)}, mode=${JSON.stringify(mode)};
 const ack=x=>Response.json(x);
 let calls=0;
 process.argv=[process.execPath,${JSON.stringify(path)},...${JSON.stringify(args)}];
 globalThis.fetch=async(url,init={})=>{
   assert.equal(init.redirect,"error");
   const link=new URL(url);
   const payload=typeof init.body==="string"?JSON.parse(init.body):{};
   if(url===root+key+".txt")return new Response(key);
   if(url==="https://api.indexnow.org/indexnow"){
    assert.deepEqual(payload.urlList,paths);assert.equal(payload.keyLocation,root+key+".txt");
    if(mode==="lost")throw Error("simulated disconnect");
    assert.equal(mode,"first");return new Response("",{status:202});
   }
   if(link.hostname==="oauth2.googleapis.com")return new Response("",{status:401});
   if(link.hostname==="www.googleapis.com"){
    assert.equal(init.headers.authorization,"Bearer offline");
    if(link.pathname.endsWith("/query")){
     const filter=new RegExp(payload.dimensionFilterGroups[0].filters[0].expression);
     for(const p of paths)assert(filter.test(p));
     assert(!filter.test(root+"guest/")&&!filter.test(root+"guides/?token=x"));
     const terms=payload.dimensions[0]==="page"?[root,root+"library/"]:["qr code fotos casamento","private@photo.invalid","unrelated"];
     return ack({rows:terms.map(v=>({keys:[v],clicks:2,impressions:134,position:8}))})
    }
    if(init.method==="PUT"){assert.equal(mode,"submit");assert(decodeURIComponent(url).endsWith(root+"sitemap.xml"));return new Response(null,{status:204})}
    return ack({permissionLevel:mode==="restricted"?"siteRestrictedUser":"siteOwner"});
   }
   if(link.hostname==="searchconsole.googleapis.com"){
    assert(paths.includes(payload.inspectionUrl));return ack({inspectionResult:{indexStatusResult:{verdict:"PASS",robotsTxtState:"ALLOWED"}}})
   }
   if(link.hostname==="ssl.bing.com"){
    assert.equal(link.searchParams.get("apikey"),"offline");
    if(link.pathname.endsWith("/SubmitFeed")){assert.equal(payload.feedUrl,root+"sitemap.xml");return ack({d:null})}
    return ack({d:[{Query:link.pathname.endsWith("GetPageStats")?root:"hochzeitsfotos qr code",Clicks:4,Impressions:105,AvgImpressionPosition:8}]});
   }
   if(link.pathname==="/api/health")return ack({ok:true});
   if(url.startsWith(root+"guides/"))return new Response('<link rel="canonical" href="'+url.split("?")[0]+'">',{headers:{"content-type":"text/html"}});
   if(url.startsWith(root+"field/notes/"))return new Response(readFileSync("public/field/notes/"+link.pathname.split("/").at(-1)));
   if(link.hostname==="api.buffer.com"){
    if(payload.query.includes("query Check")){
     if(mode==="pause"){
      const path=process.env.ALBUMDAYS_RELEASE_FILE;
      writeFileSync(path,JSON.stringify({...JSON.parse(readFileSync(path)),paused:true}));
     }
     return ack({data:{channel:{id:"test-123456",organizationId:"org-12345",service:"instagram",name:mode==="wrong"?"different":"offline-test-account",isDisconnected:false,isLocked:false,isQueuePaused:false}}});
    }
    assert.equal(mode,"accept");
    assert.equal(++calls,1);
    return ack({data:{createPost:{post:{id:"offline-receipt"}}}});
   }
   if(url==="https://api.resend.com/usage")return ack({contacts:{used:mode==="cap"?51:25,limit:100},emails:{daily:{used:1,limit:100},monthly:{used:20,limit:3000}}});
   if(url==="https://api.resend.com/broadcasts"){
    assert.equal(mode,"email");assert.equal(payload.send,true);
    assert(payload.html.includes("RESEND_UNSUBSCRIBE_URL"));
    return ack({id:"offline-email"});
   }
   throw Error("Unexpected outbound request")
 };
 if(process.env.TEST_TIME)Date.now=()=>Number(process.env.TEST_TIME);
 await import(${JSON.stringify(pathToFileURL(path).href)});
 `;
  const r = spawnSync(
    process.execPath,
    ["--input-type=module", "--eval", source],
    {
      cwd,
      encoding: "utf8",
      env: { NEXT_PUBLIC_CLOUD_ORIGIN: origin, ...options },
    },
  );
  return {
    cwd,
    code: r.status,
    error: r.stderr,
    read: (k) => JSON.parse(readFileSync(join(dir, k + ".json"))),
  };
}
test("IndexNow acknowledges changed pages once and quarantines an ambiguous delivery", () => {
  const first = runIsolated("search", "first", ["--indexnow"]);
  assert.equal(first.code, 0, first.error);
  assert.equal(first.read("indexnow").count, paths.length);
  const next = runIsolated(
    "search",
    "unchanged",
    ["--indexnow"],
    { GSC_ACCESS_TOKEN: "offline" },
    first.cwd,
  );
  assert.equal(next.code, 0, next.error);
  const lost = runIsolated("search", "lost", ["--indexnow"]);
  assert.notEqual(lost.code, 0);
  const blocked = runIsolated("search", "first", ["--indexnow"], {}, lost.cwd);
  assert.notEqual(blocked.code, 0);
  assert.match(blocked.error, /pending IndexNow/);
});
test("Webmaster transport contracts filter private rows and isolate partially failed providers", () => {
  const result = runIsolated("search", "submit", ["--submit"], {
    GSC_ACCESS_TOKEN: "offline",
    BING_WEBMASTER_KEY: "offline",
  });
  assert.equal(result.code, 0, result.error);
  const s = result.read("search");
  assert.equal(s.pages.length, 2);
  assert.equal(s.inspection.length, 3);
  assert.equal(s.queries.length, 2);
  assert(!JSON.stringify(s).includes("@photo"));
  const restricted = runIsolated("search", "restricted", ["--submit"], {
    GSC_ACCESS_TOKEN: "offline",
  });
  assert.notEqual(restricted.code, 0);
  assert.equal(restricted.read("search").inspection.length, 0);
  const partial = runIsolated("search", "partial", [], {
    GSC_REFRESH_TOKEN: "offline",
    GSC_CLIENT_ID: "client",
    GSC_CLIENT_SECRET: "secret",
    BING_WEBMASTER_KEY: "offline",
  });
  assert.notEqual(partial.code, 0);
  assert.equal(partial.read("search").pages[0].provider, "Bing");
});
test("Approval, account, last-moment pause, quota and repeat checks through isolated provider adapters", () => {
  for (const mode of ["accept", "wrong", "pause", "email", "cap"]) {
    const mail = ["email", "cap"].includes(mode);
    const parent = mkdtempSync(join(tmpdir(), "albumdays-check-")),
      cwd = join(parent, "repo"),
      file = join(parent, "release.json");
    const folder = join(cwd, "public/field/notes");
    mkdirSync(folder, { recursive: true });
    const asset = mail ? "07.jpg" : "01.mp4";
    cpSync(resolve("public/field/notes", asset), join(folder, asset));
    const start = "2028-01-01";
    const env = {
      TEST_TIME: String(Date.parse(start) + (mail ? 6 : 0) * 86400000),
      BUFFER_API_KEY: "offline",
      RESEND_API_KEY: "offline",
      ALBUMDAYS_RELEASE_FILE: file,
    };
    const release = {
      origin,
      start,
      destinations: [
        mail
          ? { ...email, days: [7] }
          : { ...testChannel, service: "instagram", days: [1] },
      ],
      paused: true,
      noPaidServices: true,
    };
    atomic(file, JSON.stringify(release));
    const review = runIsolated("distribute", mode, ["--review"], env, cwd);
    assert.equal(review.code, 0, review.error);
    const a = review.read("live-audit");
    a.at = new Date(Number(env.TEST_TIME)).toISOString();
    atomic(join(cwd, ".growth/live-audit.json"), JSON.stringify(a));
    atomic(
      file,
      JSON.stringify({
        ...release,
        paused: false,
        approvedDigest: review.read("review").digest,
      }),
    );
    const r = runIsolated("distribute", mode, ["--today"], env, cwd);
    if (mode === "accept" || mode === "email") {
      assert.equal(r.code, 0, r.error);
      const next = runIsolated("distribute", "replay", ["--today"], env, cwd);
      assert.equal(next.code, 0, next.error);
    } else assert.notEqual(r.code, 0);
  }
});
