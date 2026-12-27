import { bindings, defineConfig, triggers } from "cf/config";
import * as entrypoint from "./worker/index.ts" with { type: "cf-worker" };
const primary = process.env.NEXT_PUBLIC_CLOUD_ORIGIN || "http://localhost:8787";
const mode = process.env.ALBUMDAYS_BILLING || "off";
if (
  !["off", "test", "live"].includes(mode) ||
  (mode === "live" && process.env.ALBUMDAYS_SALES_APPROVED !== primary)
)
  throw Error("Payments locked. Check release approvals.");
const staff = process.env.ALBUMDAYS_STAFF_APPROVED;
if (staff && (staff !== primary || !primary.startsWith("https://")))
  throw Error("Staff release approval must match the HTTPS site.");
const host = process.env.ALBUMDAYS_CUSTOM_HOST;
const previous = process.env.ALBUMDAYS_PREVIOUS_ORIGIN;
if (
  host &&
  (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(host) || primary !== "https://" + host)
)
  throw Error("Custom hostname and HTTPS origin must match");
if (
  previous &&
  (!previous.startsWith("https://") ||
    new URL(previous).origin !== previous ||
    !host)
)
  throw Error("Use a complete prior HTTPS origin with the new custom host");
export default defineConfig({
  worker: {
    workersDev: true,
    previewUrls: false,
    ...(host ? { domains: [host] } : {}),
    name: "albumdays",
    entrypoint,
    compatibilityDate: "2026-12-27",
    compatibilityFlags: ["nodejs_compat"],
    assets: {
      htmlHandling: "force-trailing-slash",
      notFoundHandling: "404-page",
      runWorkerFirst: ["/api/*", "/", "/field-notes.xml"],
    },
    env: {
      PUBLIC_GUARD: bindings.rateLimit({
        namespace: "491805",
        simple: { limit: 180, period: 60 },
      }),
      DB: bindings.d1({
        name: "albumdays",
        id: process.env.ALBUMDAYS_D1_ID || undefined,
      }),
      PREVIEWS: bindings.r2({
        name: process.env.ALBUMDAYS_PREVIEWS || "albumdays-previews",
      }),
      ORIGIN: bindings.text(primary),
      PREVIOUS_ORIGIN: bindings.text(previous || primary),
      BETTER_AUTH_SECRET: bindings.secret(),
      B2_KEY_ID: bindings.secret(),
      B2_APPLICATION_KEY: bindings.secret(),
      B2_REGION: bindings.secret(),
      BILLING_MODE: bindings.text(mode),
      STAFF_MODE: bindings.text(staff ? "enabled" : "locked"),
      ...(mode !== "off" ? { STRIPE_CONFIG: bindings.secret() } : {}),
      B2_BUCKET: bindings.secret(),
    },
    triggers: [triggers.scheduled({ schedule: "*/10 * * * *" })],
    observability: {
      enabled: true,
      redactQueryString: true,
      logs: { enabled: true, invocationLogs: false, headSamplingRate: 0.05 },
      traces: { enabled: false },
    },
  },
});
