import { chromium } from "playwright";
import { root, origin, privateFile } from "./config.mjs";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: process.platform === "win32" ? "msedge" : "chrome",
});
const pages = ["", "guides/", "guides/wedding-photo-qr-code/"];
const rows = [],
  faults = [];
try {
  for (let i = 0; i < 3; i++)
    for (const route of pages) {
      const p = await browser.newPage({
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 2,
        isMobile: true,
        extraHTTPHeaders: { DNT: "1", "Sec-GPC": "1" },
      });
      p.on("request", (r) => {
        const u = new URL(r.url());
        if (
          (u.protocol.startsWith("http") && u.origin !== origin) ||
          u.pathname.startsWith("/api/")
        )
          faults.push(route + " unexpected request");
      });
      p.on("pageerror", () => faults.push(route + " script error"));
      p.on("response", (r) => {
        if (r.status() >= 400)
          faults.push(route + " bad response " + r.status());
      });
      await p.addInitScript(() => {
        Object.defineProperty(navigator, "globalPrivacyControl", {
          value: true,
        });
        window.vitals = { lcp: 0, cls: 0 };
        for (const type of ["largest-contentful-paint", "layout-shift"])
          new PerformanceObserver((l) => {
            for (const e of l.getEntries()) {
              if (type === "largest-contentful-paint")
                window.vitals.lcp = Math.round(e.startTime);
              else if (!e.hadRecentInput) window.vitals.cls += e.value;
            }
          }).observe({ type, buffered: true });
      });
      const response = await p.goto(root + route, { waitUntil: "load" });
      assert(response.ok());
      await p.waitForTimeout(2500);
      const data = await p.evaluate(() => {
        const resources = [
          ...performance.getEntriesByType("navigation"),
          ...performance.getEntriesByType("resource"),
        ];
        const transfer = (re) =>
          resources
            .filter((r) => re.test(r.name))
            .reduce((n, r) => n + r.transferSize, 0);
        return {
          ...window.vitals,
          bytes: transfer(/./),
          js: transfer(/\.js(?:\?|$)/),
          requests: resources.length,
        };
      });
      assert(
        data.bytes > 100000 && data.js > 80000 && data.lcp > 0,
        route + " missing evidence",
      );
      rows.push({ route, ...data });
      await p.context().close();
    }
  const results = pages.map((route) => {
    const median = (k) =>
      rows
        .filter((r) => r.route === route)
        .map((r) => r[k])
        .sort((a, b) => a - b)[1];
    const bytes = median("bytes"),
      js = median("js"),
      lcp = median("lcp"),
      cls = median("cls");
    if (bytes > (route ? 850000 : 1300000) || js > 320000 || cls > 0.1)
      faults.push(route + " exceeded the transfer or stability budget");
    return { route, bytes, js, lcp, cls, requests: median("requests") };
  });
  privateFile("lab", { at: new Date().toISOString(), results, rows, faults });
  console.log(results);
  assert.deepEqual(faults, []);
} finally {
  await browser.close();
}
