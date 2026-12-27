// Read-only validation against an authorized Stripe account. Never log
// keys, endpoints, customer records, provider responses or error objects.
import Stripe from "stripe";
import { offers, skus } from "../components/plans.ts";
import { readFileSync } from "node:fs";
import { isAbsolute, relative } from "node:path";
import { fileURLToPath } from "node:url";
const version = "2026-12-16.endive";
const requireValid = (valid, message) => {
  if (!valid) throw new Error(message);
};
const events = [
  "checkout.session.completed",
  "checkout.session.expired",
  "checkout.session.async_payment_failed",
  "checkout.session.async_payment_succeeded",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "invoice.paid",
  "invoice.payment_failed",
  "invoice.payment_action_required",
  "charge.refunded",
  "refund.updated",
  "refund.failed",
  "charge.dispute.created",
  "charge.dispute.updated",
  "charge.dispute.closed",
];
export async function preflight(config, origin, mode) {
  requireValid(
    ["test", "live"].includes(mode),
    "Select the billing mode explicitly",
  );
  requireValid(
    new URL(origin).origin === origin && origin.startsWith("https://"),
    "An HTTPS site origin is required",
  );
  requireValid(
    config?.key?.match(/^(s|r)k_(test|live)_[a-zA-Z0-9]+$/) &&
      config.key.includes("_" + mode + "_") &&
      /^whsec_[A-Za-z0-9]+$/.test(config.hook),
    "Wrong key mode or missing webhook signing secret",
  );
  requireValid(
    mode === "live" ||
      (config.testers?.length &&
        config.testers.every((id) => /^[a-f0-9-]{36}$/.test(id))),
    "Sandbox requires named tester references",
  );
  const stripe = new Stripe(config.key, {
    apiVersion: version,
    timeout: 9000,
    telemetry: false,
    maxNetworkRetries: 1,
  });
  const portal = await stripe.billingPortal.configurations.retrieve(
    config.portal,
  );
  const f = portal.features,
    update = f.subscription_update;
  requireValid(
    portal.active &&
      portal.livemode === (mode === "live") &&
      f.invoice_history.enabled &&
      f.payment_method_update.enabled &&
      f.subscription_cancel.enabled &&
      f.subscription_cancel.mode === "at_period_end" &&
      update.enabled &&
      update.default_allowed_updates.join(",") === "price" &&
      update.proration_behavior === "always_invoice",
    "Portal must allow invoice history, card changes, cancellation at period end and invoiced plan changes only",
  );
  const allowed = update.products?.flatMap((p) => p.prices) || [];
  const schedule = update.schedule_at_period_end.conditions;
  requireValid(
    allowed.length === 4 &&
      ["decreasing_item_amount", "shortening_interval"].every((v) =>
        schedule.some((q) => q.type === v),
      ),
    "Limit portal to four prices and schedule downgrades at period end",
  );
  requireValid(
    new Set(Object.values(config.prices)).size === 5,
    "Five distinct Stripe prices are required",
  );
  for (const k of skus) {
    const p = await stripe.prices.retrieve(config.prices[k]),
      offer = offers[k];
    requireValid(
      p.active &&
        p.currency === "usd" &&
        p.unit_amount === offer.cents &&
        p.livemode === (mode === "live") &&
        (k === "event"
          ? !p.recurring
          : p.recurring?.interval === offer.interval &&
            p.recurring.interval_count === 1 &&
            update.products.some(
              (x) => x.product === p.product && x.prices.includes(p.id),
            )),
      "Price or subscription product mismatch for " + k,
    );
  }
  const ep = await stripe.webhookEndpoints.list({ limit: 100 });
  const dest = ep.data.find(
    (w) =>
      w.url === origin + "/api/stripe/webhook" &&
      w.status === "enabled" &&
      w.api_version === version &&
      w.livemode === (mode === "live"),
  );
  requireValid(
    dest && events.every((name) => dest.enabled_events.includes(name)),
    "Configure the signed webhook, API version and required events in COMMERCIAL.md",
  );
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const source = process.env.ALBUMDAYS_SECRETS_FILE;
    requireValid(
      source &&
        isAbsolute(source) &&
        relative(process.cwd(), source).startsWith(".."),
      "Use an external secrets file",
    );
    const env = JSON.parse(readFileSync(source, "utf8"));
    await preflight(
      JSON.parse(env.STRIPE_CONFIG),
      process.env.NEXT_PUBLIC_CLOUD_ORIGIN,
      process.env.ALBUMDAYS_BILLING,
    );
    console.log(
      "Stripe plan, portal and endpoint checks passed. Test signed delivery and Checkout separately.",
    );
  } catch (e) {
    console.error(
      "Billing preflight failed. " +
        (e?.constructor === Error
          ? e.message
          : "Check secret format, access, Stripe configuration and endpoint availability."),
    );
    process.exitCode = 1;
  }
}
