import {
  root,
  paths,
  origin,
  request,
  privateFile,
  indexKey,
} from "./config.mjs";
import fs from "node:fs";
import assert from "node:assert/strict";
const env = process.env;
const submit = process.argv.includes("--submit");
const index = process.argv.includes("--indexnow");
const esc = encodeURIComponent;
const body = (x) => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(x),
});
const read = (id) => JSON.parse(fs.readFileSync(".growth/" + id + ".json"));
const date = (d) =>
  new Date(Date.now() - 86400000 * d).toISOString().slice(0, 10);
let jobs = 0;
const fresh = () => {
  const a = read("live-audit");
  assert(
    a.root === root &&
      a.live &&
      Date.now() - Date.parse(a.at) < 3600000 &&
      a.publicPages === paths.length,
    "Run a live audit first",
  );
  return a;
};
if (index) {
  assert(!origin.endsWith(".github.io"));
  const next = fresh();
  const keyLocation = root + indexKey + ".txt";
  assert.equal((await (await request(keyLocation)).text()).trim(), indexKey);
  const last = fs.existsSync(".growth/indexnow.json") ? read("indexnow") : {};
  const urlList = paths.filter((p) => last.digests?.[p] !== next.digests[p]);
  if (urlList.length) {
    const r = await request(
      "https://api.indexnow.org/indexnow",
      body({ host: new URL(origin).host, key: indexKey, keyLocation, urlList }),
    );
    assert([200, 202].includes(r.status));
    privateFile("indexnow", {
      digests: next.digests,
      at: new Date().toISOString(),
      status: r.status,
      count: urlList.length,
    });
    console.log(
      "IndexNow response",
      r.status,
      "for",
      urlList.length,
      "public URLs. This is not evidence of indexing.",
    );
  } else console.log("No public content changes");
  jobs++;
}
const queries = [],
  pages = [],
  inspection = [];
function addQuery(provider, query, impressions, clicks, position) {
  if (
    impressions < 10 ||
    typeof query !== "string" ||
    !/^[-a-zA-Z ]{4,70}$/.test(query) ||
    !/(?:photo|album|wedding|qr code|guest book|event|sign maker|picture)/i.test(
      query,
    )
  )
    return;
  queries.push({ provider, query, impressions, clicks, position });
}
let token = env.GSC_ACCESS_TOKEN;
if (!token && env.GSC_REFRESH_TOKEN) {
  assert(env.GSC_CLIENT_ID && env.GSC_CLIENT_SECRET);
  const o = await request("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({
      client_id: env.GSC_CLIENT_ID,
      client_secret: env.GSC_CLIENT_SECRET,
      refresh_token: env.GSC_REFRESH_TOKEN,
      grant_type: "refresh_token",
    }),
  });
  token = (await o.json()).access_token;
  assert(token);
}
const failed = [];
if (token)
  try {
    const scope = env.GSC_SITE || root;
    assert(
      [origin + "/", root, "sc-domain:" + new URL(origin).hostname].includes(
        scope,
      ),
    );
    const base = "https://www.googleapis.com/webmasters/v3/sites/" + esc(scope);
    const google = (url, opts = {}) =>
      request(url, {
        ...opts,
        headers: { ...opts.headers, authorization: "Bearer " + token },
      });
    const perm = (await (await google(base)).json()).permissionLevel;
    assert(["siteOwner", "siteFullUser", "siteRestrictedUser"].includes(perm));
    if (submit) {
      fresh();
      assert(perm !== "siteRestrictedUser");
      await google(base + "/sitemaps/" + esc(root + "sitemap.xml"), {
        method: "PUT",
      });
    }
    for (const dim of ["page", "query"]) {
      const r = await google(
        base + "/searchAnalytics/query",
        body({
          startDate: date(30),
          endDate: date(3),
          dimensions: [dim],
          rowLimit: 250,
          dimensionFilterGroups: [
            {
              filters: [
                {
                  dimension: "page",
                  operator: "includingRegex",
                  expression:
                    "^(" +
                    paths.map((p) => p.replace(/[.]/g, "\\.")).join("|") +
                    ")$",
                },
              ],
            },
          ],
        }),
      );
      for (const { keys, clicks, impressions, position } of (await r.json())
        .rows || []) {
        if (dim === "query")
          addQuery("Google", keys[0], impressions, clicks, position);
        else if (paths.includes(keys[0]))
          pages.push({
            provider: "Google",
            page: keys[0],
            impressions,
            clicks,
            position,
          });
      }
    }
    for (const inspectionUrl of [
      root,
      root + "guides/",
      root + "guides/wedding-photo-qr-code/",
    ]) {
      const res = await google(
        "https://searchconsole.googleapis.com/v1/urlInspection/index:inspect",
        body({ siteUrl: scope, inspectionUrl }),
      );
      const state = (await res.json()).inspectionResult?.indexStatusResult;
      assert(state);
      inspection.push({
        inspectionUrl,
        verdict: state.verdict,
        coverage: state.coverageState,
        robots: state.robotsTxtState,
        crawl: state.lastCrawlTime,
      });
    }
    jobs++;
  } catch {
    failed.push("Google Search Console");
  }
if (env.BING_WEBMASTER_KEY)
  try {
    const siteUrl = origin + "/";
    const api = (method, options) =>
      request(
        "https://ssl.bing.com/webmaster/api.svc/json/" +
          method +
          "?apikey=" +
          esc(env.BING_WEBMASTER_KEY) +
          (options ? "" : "&siteUrl=" + esc(siteUrl)),
        options,
      )
        .then((r) => r.json())
        .then((x) => {
          assert("d" in x);
          return x.d;
        });
    if (submit) {
      fresh();
      await api("SubmitFeed", body({ siteUrl, feedUrl: root + "sitemap.xml" }));
    }
    for (const r of await api("GetPageStats"))
      if (paths.includes(r.Query))
        pages.push({
          provider: "Bing",
          page: r.Query,
          impressions: r.Impressions,
          clicks: r.Clicks,
          position: r.AvgImpressionPosition,
          date: r.Date,
        });
    for (const r of await api("GetQueryStats"))
      addQuery(
        "Bing",
        r.Query,
        r.Impressions,
        r.Clicks,
        r.AvgImpressionPosition,
      );
    jobs++;
  } catch {
    failed.push("Bing Webmaster Tools");
  }
if (token || env.BING_WEBMASTER_KEY)
  privateFile("search", {
    at: new Date().toISOString(),
    pages,
    queries,
    inspection,
    failed,
  });
if (failed.length)
  throw Error(
    "Provider checks incomplete for " +
      failed.join(", ") +
      ". Check ownership and credentials.",
  );
if (!jobs || (submit && !token && !env.BING_WEBMASTER_KEY))
  throw Error(
    "Verified webmaster credentials are required. Nothing submitted to Google or Bing accounts.",
  );
if (token || env.BING_WEBMASTER_KEY)
  console.log(
    "Saved provider evidence locally. Public URL rows",
    pages.length,
    "inspections",
    inspection.length,
  );
