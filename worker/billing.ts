import Stripe from "stripe";
import { Hono } from "hono";
import { z } from "zod";
import { offers, skus, type Sku, policyVersion } from "../components/plans";
import {
  sql,
  body,
  check,
  fresh,
  rate,
  random,
  uid,
  changed,
  Fault,
  type Ctx,
  type Bindings,
} from "./common";
import { operator, audit, incident } from "./guard";

const configSchema = z
  .object({
    key: z.string().regex(/^(?:sk|rk)_(?:test|live)_[A-Za-z0-9]+$/),
    hook: z.string().regex(/^whsec_[A-Za-z0-9]+$/),
    portal: z.string().regex(/^bpc_[A-Za-z0-9]+$/),
    prices: z.record(z.enum(skus), z.string().regex(/^price_[A-Za-z0-9]+$/)),
    testers: z.array(uid).max(25).default([]),
  })
  .strict();
type Config = z.infer<typeof configSchema>;
function settings(env: Env) {
  if (env.BILLING_MODE !== "test" && env.BILLING_MODE !== "live") return;
  try {
    const config = configSchema.parse(JSON.parse(env.STRIPE_CONFIG || ""));
    if (
      new Set(Object.values(config.prices)).size !== skus.length ||
      !config.key.includes("_" + env.BILLING_MODE + "_") ||
      (!config.testers.length && env.BILLING_MODE === "test") ||
      (env.BILLING_MODE === "live" && !env.ORIGIN.startsWith("https://"))
    )
      return;
    return config;
  } catch {
    return;
  }
}
function connect(config: Config) {
  return new Stripe(config.key, {
    apiVersion: "2026-12-16.endive",
    httpClient: Stripe.createFetchHttpClient(),
    maxNetworkRetries: 0,
    timeout: 7000,
    telemetry: false,
  });
}
type Gateway = { stripe: Stripe; config: Config };
function gateway(c: Ctx, staff = false): Gateway {
  const config = settings(c.env);
  check(
    config &&
      (staff ||
        c.env.BILLING_MODE === "live" ||
        config.testers.includes(c.var.owner)),
    "Payments are unavailable. No charge was made.",
    503,
  );
  return { config, stripe: connect(config) };
}
type Row = {
  id: string;
  owner: string;
  sku: Sku;
  album: string | null;
  customer: string;
  checkout: string | null;
  subscription: string | null;
  until: number;
  active: number;
  status: string;
  closed: number;
  created: number;
  version: number;
  lease: number;
};
const fields =
  "SELECT o.*,c.customer FROM orders o JOIN customers c ON c.owner=o.owner WHERE ";
const ref = (v: string | { id: string } | null | undefined) =>
  typeof v === "string" ? v : v?.id;
const unavailable =
  "Billing could not be verified. Check your history before trying again.";
const verify: (valid: unknown) => asserts valid = (valid) =>
  check(valid, unavailable, 503);
const safeUrl = (url: string | null, host: string) => {
  verify(url && new URL(url).origin === "https://" + host);
  return url;
};
const landing = (env: Env) => env.ORIGIN + "/OneAlbum/library/?view=settings";
async function price(g: Gateway, sku: Sku) {
  const product = await g.stripe.prices.retrieve(g.config.prices[sku]),
    terms = offers[sku];
  verify(
    product.active &&
      product.currency === "usd" &&
      product.unit_amount === terms.cents &&
      (terms.interval === "once"
        ? !product.recurring
        : product.recurring?.interval === terms.interval &&
          product.recurring.interval_count === 1),
  );
}
async function open(env: Env, g: Gateway, o: Row) {
  const recurring = o.sku !== "event";
  const meta = { order: o.id, policy: policyVersion };
  check(
    await sql(
      env,
      "SELECT 1 FROM controls WHERE checkout=1 AND uploads=1 AND sharing=1 AND EXISTS(SELECT 1 FROM user WHERE id=? AND restricted=0)",
      o.owner,
    ).first(),
    "New purchases are paused.",
    409,
  );
  const session = await g.stripe.checkout.sessions.create(
    {
      mode: recurring ? "subscription" : "payment",
      customer: o.customer,
      client_reference_id: o.id,
      line_items: [{ price: g.config.prices[o.sku], quantity: 1 }],
      allowed_payment_method_types: ["card"],
      metadata: meta,
      ...(recurring
        ? { subscription_data: { metadata: meta } }
        : { payment_intent_data: { metadata: meta } }),
      success_url: landing(env) + "&billing=return#billing",
      cancel_url: landing(env) + "&billing=back#billing",
      expires_at: Math.floor(o.created / 1000) + 3600,
    },
    { idempotencyKey: "checkout-" + o.id },
  );
  verify(
    session.client_reference_id === o.id &&
      ref(session.customer) === o.customer &&
      session.livemode === (env.BILLING_MODE === "live"),
  );
  changed(
    await sql(
      env,
      "UPDATE orders SET checkout=?,status='open',checked=? WHERE id=? AND closed=0 AND checkout IS NULL",
      session.id,
      Date.now(),
      o.id,
    ).run(),
  );
  return session;
}
type Receipt = {
  id: string;
  orderId: string;
  at: number;
  amount: number;
  refunded: number;
  dispute: string | null;
  status: string;
  invoice: string | null;
};
async function receipt(
  g: Gateway,
  o: Row,
  chargeId: string,
  invoice: string | null,
): Promise<Receipt> {
  const ch = await g.stripe.charges.retrieve(chargeId);
  verify(
    ref(ch.customer) === o.customer &&
      ch.currency === "usd" &&
      ch.livemode === g.config.key.includes("_live_"),
  );
  let dispute: string | null = null;
  if (ch.disputed) {
    const list = await g.stripe.disputes.list({ charge: ch.id, limit: 10 });
    dispute =
      list.data.find(
        (d) => !["won", "warning_closed", "prevented"].includes(d.status),
      )?.status ??
      list.data[0]?.status ??
      "pending";
  }
  const status =
    dispute && !["won", "prevented", "warning_closed"].includes(dispute)
      ? "disputed"
      : ch.status !== "succeeded" || !ch.paid || !ch.captured
        ? "failed"
        : ch.refunded || ch.amount_refunded >= ch.amount
          ? "refunded"
          : ch.amount_refunded
            ? "partial"
            : "paid";
  return {
    id: ch.id,
    orderId: o.id,
    amount: ch.amount,
    refunded: ch.amount_refunded,
    dispute,
    status,
    invoice,
    at: ch.created * 1000,
  };
}
const saveReceipt = (env: Env, p: Receipt) =>
  sql(
    env,
    `INSERT INTO payments(id,orderId,at,amount,refunded,dispute,status,invoice) VALUES(?,?,?,?,?,?,?,?)
 ON CONFLICT(id) DO UPDATE SET refunded=excluded.refunded,dispute=excluded.dispute,status=excluded.status WHERE orderId=excluded.orderId`,
    p.id,
    p.orderId,
    p.at,
    p.amount,
    p.refunded,
    p.dispute,
    p.status,
    p.invoice,
  );
async function chargeFor(g: Gateway, pi: string) {
  const intent = await g.stripe.paymentIntents.retrieve(pi);
  return ref(intent.latest_charge);
}
// A webhook is a prompt to read Stripe, never a command to grant storage.
// Keep the fetches inside a bounded per-order lease. Expired leases cannot commit.
async function reconcile(env: Env, g: Gateway, id: string, extra?: string) {
  const lease = Date.now() + 90000;
  const lock = await sql(
    env,
    "UPDATE orders SET lease=? WHERE id=? AND lease<? AND owner IS NOT NULL RETURNING id",
    lease,
    id,
    Date.now(),
  ).first();
  check(lock, "Billing is already syncing. Try again shortly.", 409);
  try {
    const o = await sql(env, fields + "o.id=?", id).first<Row>();
    verify(o);
    if (!o.checkout) {
      if (Date.now() - o.created < 1500000) {
        await open(env, g, o);
        await sql(
          env,
          "UPDATE orders SET lease=0 WHERE id=? AND lease=?",
          id,
          lease,
        ).run();
        return;
      }
      // A lost provider reply must not generate a second session. Inspect this customer's sessions first.
      const sessions = await g.stripe.checkout.sessions.list({
        customer: o.customer,
        created: { gte: Math.floor(o.created / 1000) },
        limit: 50,
      });
      const found = sessions.data.find((s) => s.client_reference_id === id);
      if (!found) {
        verify(!sessions.has_more && Date.now() - o.created > 3700000);
        await sql(
          env,
          "UPDATE orders SET closed=1,status='expired',checked=?,lease=0 WHERE id=? AND lease=?",
          Date.now(),
          id,
          lease,
        ).run();
        return;
      }
      o.checkout = found.id;
    }
    const s = await g.stripe.checkout.sessions.retrieve(o.checkout);
    verify(
      s.client_reference_id === id &&
        ref(s.customer) === o.customer &&
        s.livemode === (env.BILLING_MODE === "live") &&
        s.metadata?.order === id,
    );
    let status: string = s.status || "open",
      closed = status === "expired",
      cancel = false,
      active = false,
      until = o.until,
      sku = o.sku,
      subscription = ref(s.subscription) || null,
      p: Receipt | undefined;
    if (s.status === "complete") {
      if (o.sku === "event") {
        verify(
          s.mode === "payment" &&
            s.currency === "usd" &&
            s.amount_total === offers.event.cents,
        );
        const pi = ref(s.payment_intent);
        verify(pi);
        const charge = await chargeFor(g, pi);
        verify(charge);
        p = await receipt(g, o, charge, null);
        until = p.at + 30 * 86400000;
        status = s.payment_status === "paid" ? p.status : "processing";
        active = ["paid", "partial"].includes(status) && until > Date.now();
        closed = until <= Date.now() || status === "refunded";
        if (until <= Date.now()) status = "ended";
      } else {
        verify(s.mode === "subscription" && subscription);
        const sub = await g.stripe.subscriptions.retrieve(subscription, {
          expand: ["latest_invoice"],
        });
        const it = sub.items.data[0],
          inv = sub.latest_invoice;
        verify(
          sub.metadata.order === id &&
            ref(sub.customer) === o.customer &&
            sub.items.data.length === 1 &&
            it.quantity === 1,
        );
        const actual = skus.find((k) => g.config.prices[k] === it.price.id);
        verify(
          actual &&
            actual !== "event" &&
            offers[actual].cents === it.price.unit_amount &&
            it.price.currency === "usd" &&
            it.price.recurring?.interval === offers[actual].interval,
        );
        status = sub.status;
        cancel = sub.cancel_at_period_end || !!sub.cancel_at;
        closed = ["canceled", "incomplete_expired"].includes(status);
        if (
          inv &&
          typeof inv !== "string" &&
          inv.status === "paid" &&
          sub.status === "active" &&
          !sub.pause_collection
        ) {
          verify(
            ref(inv.customer) === o.customer &&
              inv.currency === "usd" &&
              inv.amount_remaining === 0,
          );
          if (inv.amount_paid > 0) {
            const paid = await g.stripe.invoicePayments.list({
              invoice: inv.id,
              status: "paid",
              limit: 5,
            });
            verify(paid.data.length === 1 && !paid.has_more);
            const pay = paid.data[0].payment;
            const intent = ref(pay.payment_intent);
            const charge =
              ref(pay.charge) || (intent && (await chargeFor(g, intent)));
            verify(charge);
            p = await receipt(g, o, charge, inv.id);
            if (!["paid", "partial"].includes(p.status)) status = p.status;
          }
          if (status === "active") {
            sku = actual;
            until = it.current_period_end * 1000;
            active = until > Date.now();
          }
        } else if (!closed) {
          if (sub.status === "active") status = "processing";
          // Never promote an unpaid upgrade. Honor only time already verified as paid.
          active =
            !!o.active &&
            until > Date.now() &&
            ["past_due", "processing"].includes(status);
        }
      }
    }
    const ops: D1PreparedStatement[] = [];
    if (p) ops.push(saveReceipt(env, p));
    if (extra && extra !== p?.id) {
      const old = await sql(
        env,
        "SELECT invoice FROM payments WHERE id=? AND orderId=?",
        extra,
        o.id,
      ).first<{ invoice: string | null }>();
      if (old)
        ops.push(saveReceipt(env, await receipt(g, o, extra, old.invoice)));
    }
    if (o.closed) {
      active = false;
      closed = true;
    }
    ops.push(
      sql(
        env,
        `UPDATE orders SET sku=?,checkout=?,subscription=?,status=?,active=?,until=?,closed=?,cancel=?,lease=0,checked=?,failures=0,version=version+1 WHERE id=? AND lease=? AND version=?`,
        sku,
        s.id,
        subscription,
        status,
        +active,
        until,
        +closed,
        +cancel,
        Date.now(),
        id,
        lease,
        o.version,
      ),
      sql(env, "INSERT INTO checks SELECT changes()=1"),
      sql(env, "DELETE FROM checks"),
    );
    if (o.status !== status || o.sku !== sku || o.active !== +active)
      ops.push(audit(env, null, "billing." + status, id, sku));
    await env.DB.batch(ops);
  } catch (err) {
    await sql(
      env,
      "UPDATE orders SET failures=failures+1,checked=?,lease=0 WHERE id=? AND lease=?",
      Date.now(),
      id,
      lease,
    ).run();
    await incident(env, "payment_failed");
    throw err;
  }
}
export async function sweepBilling(env: Env) {
  const config = settings(env);
  if (!config) return env.BILLING_MODE && env.BILLING_MODE !== "off" ? 1 : 0;
  const g = { config, stripe: connect(config) };
  const now = Date.now();
  const rows = (
    await sql(
      env,
      "SELECT id FROM orders WHERE closed=0 AND lease<? AND checked < ? - CASE WHEN failures>0 OR status IN ('opening','open','processing') THEN 300000 ELSE 21600000 END ORDER BY checked LIMIT 3",
      now,
      now,
    ).all<{ id: string }>()
  ).results;
  let failed = 0;
  for (const row of rows)
    try {
      await reconcile(env, g, row.id);
    } catch {
      failed++;
    }
  return failed;
}

export async function webhook(c: Ctx) {
  const { env } = c;
  check(
    new URL(c.req.url).origin === env.ORIGIN &&
      c.req.method === "POST" &&
      c.req.header("Content-Type")?.split(";")[0] === "application/json" &&
      !c.req.header("Content-Encoding"),
    "Invalid webhook.",
    400,
  );
  const length = Number(c.req.header("Content-Length"));
  check(
    Number.isSafeInteger(length) && length > 0 && length <= 524288,
    "Invalid payload size.",
    413,
  );
  const g = gateway(c, true),
    header = c.req.header("stripe-signature") || "";
  let event: Stripe.Event;
  try {
    const ts = Number(/(?:^|,)t=(\d+)/.exec(header)?.[1]);
    if (!Number.isSafeInteger(ts) || Math.abs(ts - Date.now() / 1000) > 300)
      throw Error();
    event = await g.stripe.webhooks.constructEventAsync(
      new Uint8Array(await c.req.arrayBuffer()),
      header,
      g.config.hook,
      300,
      Stripe.createSubtleCryptoProvider(),
    );
  } catch {
    await rate(c, "webhook-invalid", 15);
    await incident(env, "bad_webhook");
    throw new Fault(400, "Invalid webhook signature.");
  }
  check(
    event.livemode === (env.BILLING_MODE === "live") &&
      !event.account &&
      /^evt_[A-Za-z0-9]+$/.test(event.id),
    "Wrong event source.",
    400,
  );
  if (await sql(env, "SELECT 1 FROM deliveries WHERE id=?", event.id).first())
    return c.json({ received: true });
  const obj = event.data.object as {
    id: string;
    customer?: string;
    charge?: string;
    object: string;
    client_reference_id?: string;
  };
  let o: { id: string } | null = null,
    charge: string | undefined;
  if (obj.object === "checkout.session") {
    o = await sql(
      env,
      "SELECT id FROM orders WHERE id=? AND owner IS NOT NULL",
      obj.client_reference_id || "",
    ).first();
  } else if (obj.object === "subscription") {
    o = await sql(
      env,
      "SELECT id FROM orders WHERE subscription=? AND owner IS NOT NULL",
      obj.id,
    ).first();
  } else if (["charge", "refund", "dispute"].includes(obj.object)) {
    charge = obj.object === "charge" ? obj.id : obj.charge;
    if (charge)
      o = await sql(
        env,
        "SELECT o.id FROM payments p JOIN orders o ON o.id=p.orderId WHERE p.id=? AND o.owner IS NOT NULL",
        charge,
      ).first();
  }
  if (
    !o &&
    obj.customer &&
    ["subscription", "invoice", "charge", "payment_intent"].includes(obj.object)
  )
    o = await sql(
      env,
      "SELECT id FROM orders JOIN customers USING(owner) WHERE closed=0 AND customer=?",
      obj.customer,
    ).first();
  if (o) {
    try {
      await reconcile(env, g, o.id, charge);
    } catch {
      throw new Fault(503, unavailable);
    }
  }
  await sql(
    env,
    "INSERT OR IGNORE INTO deliveries VALUES(?,?,?)",
    event.id,
    event.type,
    Date.now(),
  ).run();
  return c.json({ received: true });
}
export const billing = new Hono<Bindings>();
billing.get("/me/billing", async (c) => {
  const id = c.var.owner,
    config = settings(c.env);
  const permitted =
    !!config && (c.env.BILLING_MODE === "live" || config.testers.includes(id));
  const offset = z.coerce
    .number()
    .int()
    .min(0)
    .max(100000)
    .parse(c.req.query("offset") || 0);
  const [orders, payments, portal, staff, live] = await c.env.DB.batch([
    sql(
      c.env,
      "SELECT id,sku,status,active,cancel,until,created,closed,album FROM orders WHERE owner=? ORDER BY created DESC LIMIT 25",
      id,
    ),
    sql(
      c.env,
      "SELECT p.id,p.at,p.amount,p.refunded,p.status,p.dispute,p.orderId FROM payments p JOIN orders o ON o.id=p.orderId WHERE o.owner=? ORDER BY p.at DESC,p.id LIMIT 21 OFFSET ?",
      id,
      offset,
    ),
    sql(c.env, "SELECT 1 FROM customers WHERE owner=?", id),
    sql(c.env, "SELECT 1 FROM staff WHERE owner=?", id),
    sql(
      c.env,
      "SELECT 1 FROM controls WHERE checkout=1 AND uploads=1 AND sharing=1",
    ),
  ]);
  return c.json({
    mode: permitted ? c.env.BILLING_MODE : "off",
    enabled: permitted && !!live.results.length && !c.var.restricted,
    operator: c.env.STAFF_MODE === "enabled" && !!staff.results.length,
    restricted: c.var.restricted,
    portal: permitted && !!portal.results.length,
    orders: orders.results,
    payments: payments.results.slice(0, 20),
    more: payments.results.length > 20,
  });
});
billing.post("/me/checkout", async (c) => {
  fresh(c);
  const g = gateway(c),
    owner = c.var.owner,
    env = c.env;
  await rate(c, "checkout", 6, 3600, owner);
  const a = await body(
    c,
    z
      .object({
        sku: z.enum(skus),
        album: uid.optional(),
        policy: z.literal(policyVersion),
      })
      .strict(),
  );
  check((a.sku === "event") === !!a.album);
  const prior = await sql(
    env,
    fields + "o.owner=? AND o.closed=0",
    owner,
  ).first<Row>();
  if (prior) {
    check(
      prior.sku === a.sku &&
        prior.album === (a.album ?? null) &&
        prior.checkout &&
        prior.status === "open",
      "Manage the current plan or finish your open Checkout first.",
      409,
    );
    check(
      await sql(
        env,
        "SELECT 1 FROM controls WHERE checkout=1 AND uploads=1 AND sharing=1",
      ).first(),
      "New purchases paused.",
      409,
    );
    const s = await g.stripe.checkout.sessions.retrieve(prior.checkout);
    check(
      s.status === "open" && ref(s.customer) === prior.customer,
      "Refresh billing to check your order.",
      409,
    );
    return c.json({ url: safeUrl(s.url, "checkout.stripe.com") });
  }
  await price(g, a.sku);
  let customer = await sql(
    env,
    "SELECT customer FROM customers WHERE owner=?",
    owner,
  ).first<string>("customer");
  if (!customer) {
    const record = await g.stripe.customers.create(
      { description: "AlbumDays library" },
      { idempotencyKey: "customer-" + owner },
    );
    verify(record.livemode === (env.BILLING_MODE === "live"));
    customer = record.id;
    await sql(
      env,
      "INSERT INTO customers VALUES(?,?) ON CONFLICT(owner) DO NOTHING",
      owner,
      customer,
    ).run();
  }
  const id = random();
  await env.DB.batch([
    sql(
      env,
      "INSERT INTO orders(id,owner,sku,album,created) VALUES(?,?,?,?,?)",
      id,
      owner,
      a.sku,
      a.album || null,
      Date.now(),
    ),
    audit(env, owner, "checkout.consent", id, a.sku + " " + policyVersion),
  ]);
  const row = await sql(env, fields + "o.id=?", id).first<Row>();
  verify(row);
  const s = await open(env, g, row);
  return c.json({ url: safeUrl(s.url, "checkout.stripe.com") });
});
billing.post("/me/portal", async (c) => {
  fresh(c);
  const g = gateway(c);
  await rate(c, "portal", 10, 600, c.var.owner);
  const customer = await sql(
    c.env,
    "SELECT customer FROM customers WHERE owner=?",
    c.var.owner,
  ).first<string>("customer");
  check(customer, "No billing profile.", 404);
  const s = await g.stripe.billingPortal.sessions.create({
    customer,
    configuration: g.config.portal,
    return_url: landing(c.env) + "&billing=return#billing",
  });
  await audit(c.env, c.var.owner, "portal.open").run();
  return c.json({ url: safeUrl(s.url, "billing.stripe.com") });
});
billing.post("/me/billing/:operation", async (c) => {
  const g = gateway(c),
    op = z
      .enum(["sync", "cancel", "renew", "abandon", "end"])
      .parse(c.req.param("operation"));
  if (op !== "sync") fresh(c);
  await rate(c, "manage", 15, 600, c.var.owner);
  const { id } = await body(c, z.object({ id: uid }));
  const o = await sql(
    c.env,
    fields + "o.id=? AND o.owner=? AND o.closed=0",
    id,
    c.var.owner,
  ).first<Row>();
  check(o, "No open purchase.", 404);
  if (op === "abandon") {
    check(o.status === "open" && o.checkout);
    await g.stripe.checkout.sessions.expire(
      o.checkout,
      {},
      { idempotencyKey: "abandon-" + id },
    );
  } else if (op === "end") {
    check(
      o.subscription && c.req.header("X-Confirm") === "END",
      "Confirm the immediate end of this plan.",
    );
    const current = await g.stripe.subscriptions.retrieve(o.subscription);
    verify(
      ref(current.customer) === o.customer && current.metadata.order === o.id,
    );
    if (current.status !== "canceled")
      await g.stripe.subscriptions.cancel(o.subscription, {
        invoice_now: false,
        prorate: false,
      });
  } else if (op !== "sync") {
    check(o.subscription);
    await g.stripe.subscriptions.update(
      o.subscription,
      { cancel_at_period_end: op === "cancel" },
      { idempotencyKey: op + "-" + id + "-" + o.version },
    );
  }
  await reconcile(c.env, g, id);
  await audit(c.env, c.var.owner, "billing." + op, id).run();
  return c.json({ ok: true });
});
billing.post("/me/admin/finance", async (c) => {
  await operator(c, ["finance"]);
  const g = gateway(c, true),
    env = c.env;
  await rate(c, "finance", 10, 600, c.var.owner);
  const { action, id, reason } = await body(
    c,
    z.object({
      action: z.enum(["refund", "sync", "cancel"]),
      id: z.string().max(100),
      reason: z.string().trim().min(6).max(180),
    }),
  );
  const p =
    action === "refund"
      ? await sql(
          env,
          "SELECT orderId FROM payments WHERE id=? AND status IN ('paid','partial')",
          id,
        ).first<string>("orderId")
      : null;
  const o = await sql(
    env,
    fields + "o.id=?",
    action === "refund" ? p || "" : id,
  ).first<Row>();
  check(o && o.owner !== c.var.owner, "This operation is unavailable.", 409);
  await audit(
    env,
    c.var.owner,
    "staff." + action + ".request",
    id,
    reason,
  ).run();
  if (action === "refund") {
    const current = await receipt(g, o, id, null);
    check(
      ["partial", "paid"].includes(current.status),
      "Check this payment in Stripe.",
      409,
    );
    const result = await g.stripe.refunds.create(
      { charge: id, reason: "requested_by_customer" },
      { idempotencyKey: "refund-" + id + "-" + current.refunded },
    );
    await audit(
      env,
      c.var.owner,
      "staff.refund." + (result.status || "requested"),
      id,
    ).run();
  } else if (action === "cancel") {
    check(o.subscription && !o.closed);
    await g.stripe.subscriptions.update(
      o.subscription,
      { cancel_at_period_end: true },
      { idempotencyKey: "staff-cancel-" + id + "-" + o.version },
    );
  }
  await reconcile(env, g, o.id, p ? id : undefined);
  await audit(env, c.var.owner, "staff." + action + ".checked", id).run();
  return c.json({ ok: true });
});
