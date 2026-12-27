// Stripe SDK contract tests only. No requests leave the test process.
// The payment provider must also pass a real sandbox acceptance run before selling.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import Stripe from "stripe";
import { Response } from "miniflare";
import { runtime } from "./runtime.mjs";
import { launch, device, enroll, request, origin } from "./support.mjs";

test("Signed Stripe contracts, verified plans and bounded reservations", async (t) => {
  const id = randomUUID(),
    hook = "whsec_" + randomBytes(24).toString("hex");
  const config = {
    key: "sk_test_" + randomBytes(24).toString("hex"),
    hook,
    portal: "bpc_test",
    testers: [id],
    prices: {
      plus_month: "price_month",
      plus_year: "price_year",
      studio_month: "price_high",
      studio_year: "price_annual",
      event: "price_event",
    },
  };
  const sdk = new Stripe(config.key);
  const customer = "cus_boundary",
    time = Math.floor(Date.now() / 1000);
  let order,
    session,
    sub,
    fail = false,
    dispute = "needs_response",
    created = 0,
    charge = "ch_first",
    outage = false;
  const charges = {},
    requests = [];
  const prices = {
    price_month: {
      unit_amount: 400,
      recurring: { interval: "month", interval_count: 1 },
    },
    price_annual: {
      unit_amount: 6600,
      recurring: { interval: "year", interval_count: 1 },
    },
    price_event: { unit_amount: 600, recurring: null },
  };
  const respond = (body) =>
    new Response(JSON.stringify(body), {
      headers: { "content-type": "application/json" },
    });
  const provider = async (r) => {
    const url = new URL(r.url),
      path = url.pathname.slice(4),
      data = new URLSearchParams(await r.text());
    if (
      url.host !== "api.stripe.com" ||
      url.protocol !== "https:" ||
      r.headers.get("stripe-version") !== "2026-12-16.endive"
    )
      return new Response(null, { status: 403 });
    requests.push(path);
    if (outage) return new Response("{}", { status: 503 });
    if (path === "customers") return respond({ id: customer, livemode: false });
    if (path.startsWith("prices/"))
      return respond({
        id: path.slice(7),
        currency: "usd",
        active: true,
        ...prices[path.slice(7)],
      });
    if (path === "checkout/sessions") {
      assert.equal(data.get("customer"), customer);
      assert.equal(data.get("allowed_payment_method_types[0]"), "card");
      assert.equal(data.get("line_items[0][quantity]"), "1");
      assert.equal(
        data.get("success_url"),
        origin + "/OneAlbum/library/?view=settings&billing=return#billing",
      );
      order = data.get("client_reference_id");
      assert.equal(data.get("metadata[order]"), order);
      assert.equal(r.headers.get("idempotency-key"), "checkout-" + order);
      const event = data.get("mode") === "payment";
      assert.equal(
        data.get("line_items[0][price]"),
        event ? "price_event" : "price_month",
      );
      created++;
      session = {
        id: "cs_test_" + created,
        object: "checkout.session",
        client_reference_id: order,
        metadata: { order },
        customer,
        livemode: false,
        status: "open",
        url: "https://checkout.stripe.com/c/pay/isolated",
        mode: data.get("mode"),
        subscription: null,
      };
      return respond(session);
    }
    if (path === "checkout/sessions/" + session?.id) return respond(session);
    if (path === "subscriptions/sub_lake") {
      if (r.method === "DELETE") sub.status = "canceled";
      if (r.method === "POST")
        sub.cancel_at_period_end = data.get("cancel_at_period_end") === "true";
      return respond(sub);
    }
    if (path === "invoice_payments")
      return respond({
        data: [{ payment: { payment_intent: "pi_lake" } }],
        has_more: false,
      });
    if (path === "payment_intents/pi_lake")
      return respond({ latest_charge: charge });
    if (path.startsWith("charges/"))
      return respond({
        ...charges[path.slice(8)],
        customer: fail ? "cus_wrong" : customer,
      });
    if (path === "disputes") return respond({ data: [{ status: dispute }] });
    if (path === "billing_portal/sessions") {
      assert.equal(data.get("customer"), customer);
      assert.equal(data.get("configuration"), config.portal);
      return respond({ url: "https://billing.stripe.com/p/session/isolated" });
    }
    if (path === "refunds") {
      const key = data.get("charge");
      charges[key].refunded = true;
      charges[key].amount_refunded = charges[key].amount;
      return respond({ status: "succeeded" });
    }
    return new Response("{}", { status: 404 });
  };
  const { mf, db } = await runtime({
    port: 8787,
    outboundService: provider,
    bindings: {
      STAFF_MODE: "enabled",
      STRIPE_CONFIG: JSON.stringify(config),
      BILLING_MODE: "test",
    },
  });
  t.after(() => mf.dispose());
  const b = await launch();
  t.after(() => b.close());
  const p = (await device(b)).page,
    other = (await device(b)).page;
  assert.equal(await enroll(p), 200);
  const call = (u, d, h) => request(p, "me/" + u, d, h);
  const original = (await call("library")).body.profile.id;
  // Assign the disposable user the pre-authorized sandbox identity. Keep the WebAuthn session.
  await db.batch([
    db
      .prepare(
        "INSERT INTO user(id,email,name,createdAt,updatedAt) VALUES(?,?,'',0,0)",
      )
      .bind(id, id + "@passkey.invalid"),
    db.prepare("UPDATE session SET userId=? WHERE userId=?").bind(id, original),
    db.prepare("UPDATE passkey SET userId=? WHERE userId=?").bind(id, original),
    db.prepare("DELETE FROM user WHERE id=?").bind(original),
  ]);
  assert.equal(await enroll(other), 200);
  const staff = (await request(other, "me/library")).body.profile.id;
  const plan = async () => (await call("library")).body.profile.plan;
  const pay = { sku: "plus_month", policy: "2026-12-27" };
  let seq = 1;
  async function hookEvent(obj = session, options = {}) {
    const payload = JSON.stringify({
      object: "event",
      id: options.id || "evt_" + seq++,
      livemode: !!options.live,
      type: options.type || "checkout.session.completed",
      data: { object: obj },
    });
    const header = sdk.webhooks.generateTestHeaderString({
      payload,
      secret: hook,
      timestamp: options.timestamp || Math.floor(Date.now() / 1000),
    });
    return (
      await mf.dispatchFetch(origin + "/api/stripe/webhook", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Stripe-Signature": header,
        },
        body: payload + (options.tamper ? " " : ""),
      })
    ).status;
  }
  const album = randomUUID();
  await call("album", {
    id: album,
    name: "Test",
    type: "Trip",
    date: "2026-12-27",
  });
  const insert = (book, size) =>
    db
      .prepare(
        "INSERT INTO media(id,owner,album,name,type,size,previewSize,by,source,date,digest,expiry,secret) VALUES(?,?,?,'a.jpg','image/jpeg',?,1,'Me','library',0,?,0,'x')",
      )
      .bind(randomUUID(), id, book, size, randomUUID())
      .run();
  const paid = (key, amount) => ({
    id: key,
    object: "charge",
    livemode: false,
    amount,
    currency: "usd",
    amount_refunded: 0,
    status: "succeeded",
    paid: true,
    captured: true,
    created: time,
    disputed: false,
  });
  await t.test(
    "No signed-out sale, no tester bypass, no price injection or unsigned, future, stale or live event",
    async () => {
      assert.equal(
        (
          await mf.dispatchFetch(origin + "/api/me/checkout", {
            method: "POST",
            body: "{}",
            headers: {
              "Content-Type": "application/json",
              "X-AlbumDays": "1",
              Origin: origin,
            },
          })
        ).status,
        401,
      );
      assert.equal((await request(other, "me/checkout", pay)).status, 503);
      assert.equal(
        (await call("checkout", { ...pay, price: "price_other" })).status,
        400,
      );
      assert.equal(await hookEvent({}, { tamper: true }), 400);
      assert.equal(await hookEvent({}, { timestamp: time - 360 }), 400);
      assert.equal(await hookEvent({}, { timestamp: time + 360 }), 400);
      assert.equal(await hookEvent({}, { live: true }), 400);
      assert.equal(requests.length, 0);
    },
  );
  await t.test(
    "Racing Checkout creates one purchase, redirects cannot authorize storage",
    async () => {
      const rr = await Promise.all([
        call("checkout", pay),
        call("checkout", pay),
      ]);
      assert(
        rr.some((r) => r.status === 200),
        JSON.stringify(rr),
      );
      assert.equal(created, 1);
      assert.equal(
        (await db.prepare("SELECT count(*) n FROM orders").first()).n,
        1,
      );
      assert.equal(await plan(), null);
      await insert(album, 1e9);
      await assert.rejects(insert(album, 1), /album_limit/);
      assert.equal(
        (await call("delete", {}, { "X-Confirm": "DELETE" })).status,
        409,
      );
      assert.equal(
        (await call("portal", {})).body.url,
        "https://billing.stripe.com/p/session/isolated",
      );
    },
  );
  await t.test(
    "Mismatched charge, processor outage, same event retry and replay",
    async () => {
      Object.assign(session, {
        status: "complete",
        payment_status: "paid",
        subscription: "sub_lake",
      });
      sub = {
        id: "sub_lake",
        object: "subscription",
        customer,
        status: "active",
        metadata: { order },
        items: {
          data: [
            {
              price: {
                id: "price_month",
                currency: "usd",
                ...prices.price_month,
              },
              quantity: 1,
              current_period_end: time + 86400,
            },
          ],
        },
        latest_invoice: {
          id: "in_one",
          currency: "usd",
          status: "paid",
          customer,
          amount_paid: 400,
          amount_remaining: 0,
        },
      };
      charges[charge] = paid(charge, 400);
      const fire = () => hookEvent(session, { id: "evt_repeat" });
      fail = true;
      assert.equal(await fire(), 503);
      fail = false;
      assert.equal(await plan(), null);
      outage = true;
      assert.equal(await fire(), 503);
      outage = false;
      assert.equal(await fire(), 200);
      const count = requests.length;
      assert.equal(await fire(), 200);
      assert.equal(requests.length, count);
      assert.equal((await plan()).total, 4e9);
      await insert(album, 1e9);
      await assert.rejects(insert(album, 1), /album_limit/);
    },
  );
  await t.test(
    "Cancel, resume renewal, failed upgrade cannot promote, paid annual change and late event",
    async () => {
      assert.equal((await call("billing/cancel", { id: order })).status, 200);
      assert.equal((await call("billing")).body.orders[0].cancel, 1);
      assert.equal((await call("billing/renew", { id: order })).status, 200);
      assert.equal((await call("billing")).body.orders[0].cancel, 0);
      const old = structuredClone(sub);
      sub.items.data[0].price = {
        id: "price_annual",
        currency: "usd",
        ...prices.price_annual,
      };
      sub.status = "past_due";
      sub.latest_invoice.status = "open";
      assert.equal(
        await hookEvent(sub, { type: "invoice.payment_failed" }),
        200,
      );
      assert.equal((await plan()).sku, "plus_month");
      sub.status = "active";
      sub.latest_invoice = {
        ...sub.latest_invoice,
        id: "in_more",
        status: "paid",
        amount_paid: 6600,
      };
      charge = "ch_more";
      charges[charge] = paid(charge, 6600);
      assert.equal(
        await hookEvent(old, { type: "customer.subscription.updated" }),
        200,
      );
      assert.equal((await plan()).sku, "studio_year");
      assert.equal((await call("billing")).body.payments.length, 2);
    },
  );
  await t.test(
    "Partial refund, open dispute, win, full refund, cancellation and no silent file loss",
    async () => {
      const ch = charges[charge];
      ch.amount_refunded = 50;
      assert.equal(await hookEvent(ch, { type: "charge.refunded" }), 200);
      assert.equal((await plan()).sku, "studio_year");
      ch.disputed = true;
      const event = { object: "dispute", charge };
      assert.equal(
        await hookEvent(event, { type: "charge.dispute.created" }),
        200,
      );
      assert.equal(await plan(), null);
      dispute = "won";
      assert.equal(
        await hookEvent(event, { type: "charge.dispute.closed" }),
        200,
      );
      assert.equal((await plan()).sku, "studio_year");
      const refund = {
        action: "refund",
        id: charge,
        reason: "Case 144 reimbursement",
      };
      assert.equal(
        (await request(other, "me/admin/finance", refund)).status,
        403,
      );
      await db
        .prepare("INSERT INTO staff VALUES(?,'finance',0)")
        .bind(staff)
        .run();
      assert.equal(
        (await request(other, "me/admin/finance", refund)).status,
        200,
      );
      assert.equal(
        (await request(other, "me/admin/finance", refund)).status,
        409,
      );
      assert.equal(await plan(), null);
      assert.equal((await call("billing/end", { id: order })).status, 400);
      assert.equal(
        (await call("billing/end", { id: order }, { "X-Confirm": "END" }))
          .status,
        200,
      );
      assert.equal(sub.status, "canceled");
      assert.equal(
        await hookEvent(sub, { type: "customer.subscription.deleted" }),
        200,
      );
      assert.equal(
        (await db.prepare("SELECT count(*) n FROM media").first()).n,
        2,
      );
    },
  );
  await t.test(
    "Single-event entitlement, album scope, expiry and no deletion on downgrade",
    async () => {
      const a2 = randomUUID();
      await call("album", {
        id: a2,
        name: "Other",
        type: "Trip",
        date: "2026-12-27",
      });
      assert.equal(
        (await call("checkout", { ...pay, sku: "event", album })).status,
        200,
      );
      charge = "ch_pass";
      charges[charge] = paid(charge, 600);
      Object.assign(session, {
        status: "complete",
        payment_status: "paid",
        payment_intent: "pi_lake",
        currency: "usd",
        amount_total: 600,
      });
      assert.equal(await hookEvent(), 200);
      assert.equal((await plan()).album, album);
      assert.equal((await plan()).until, (time + 30 * 86400) * 1000);
      await insert(a2, 1e9);
      await assert.rejects(insert(a2, 1), /album_limit|account_limit/);
      await db.prepare("UPDATE orders SET until=1 WHERE sku='event'").run();
      assert.equal(await plan(), null);
      assert.equal(
        (
          await db
            .prepare("SELECT reserved FROM user WHERE id=?")
            .bind(id)
            .first()
        ).reserved,
        3e9,
      );
    },
  );
});
