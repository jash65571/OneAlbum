"use client";
import Link from "next/link";
import { useState, useEffect } from "react";
import {
  ArrowUpRight,
  ArrowRight,
  ShieldCheck,
  CreditCard,
} from "lucide-react";
import { useStore, refresh } from "./store";
import { bytes } from "./model";
import { Dialog } from "./ui";
import { api, ownerApi } from "./cloud";
import { explain } from "./cases";
import {
  skus,
  offers,
  policyVersion,
  usd,
  type Billing,
  type Sku,
} from "./plans";
const when = (n: number) => new Date(n).toLocaleDateString();
const price = (k: Sku) =>
  usd(offers[k].cents) + (k === "event" ? " once" : " / " + offers[k].interval);
export function PriceSheet() {
  const [annual, set] = useState(false);
  return (
    <div className="planSheet">
      <div className="serviceLinks">
        <h2>Storage options</h2>
        <div className="opsTabs">
          {["Monthly", "Annual"].map((v, i) => (
            <button
              aria-pressed={annual === !!i}
              onClick={() => set(!!i)}
              key={v}
            >
              {v}
            </button>
          ))}
        </div>
      </div>
      <div className="planRow">
        <b>Free</b>
        <span>2 GB total · 1 GB per album</span>
        <b>$0</b>
      </div>
      {skus
        .filter((k) => k === "event" || k.endsWith(annual ? "year" : "month"))
        .map((k) => (
          <div className="planRow" key={k}>
            <b>{offers[k].name}</b>
            <span>
              {offers[k].gb} GB total · {offers[k].album} GB{" "}
              {k === "event" ? "for a selected album for 30 days" : "per album"}
            </span>
            <b>{price(k)}</b>
          </div>
        ))}
      <p>
        Prices in USD.{" "}
        {process.env.NEXT_PUBLIC_SELLING === "live"
          ? "Check availability in Settings."
          : "This is a preview of paid plans. Public checkout is closed."}{" "}
        No card is needed for the free library. Each file can be up to 1 GB.
        Subscriptions renew until canceled. The event pass ends automatically.
      </p>
      <div className="serviceLinks">
        <Link href="/library/?view=settings#billing" className="pill outline">
          Check availability <ArrowUpRight />
        </Link>
        <Link className="underline" href="/refunds/">
          Payments and refunds
        </Link>
      </div>
    </div>
  );
}
type Access = {
  recent: { at: number; action: string }[];
  keys: {
    id: string;
    createdAt: number;
    backedUp: number;
    deviceType: string;
  }[];
  sessions: {
    id: string;
    createdAt: number;
    expiresAt: number;
    current: boolean;
  }[];
};
export function Membership() {
  const { profile: p, albums } = useStore();
  const [data, set] = useState<Billing>(),
    [issue, fail] = useState(""),
    [busy, wait] = useState(false),
    [sku, choose] = useState<Sku>("plus_month"),
    [book, pick] = useState(""),
    [accepted, accept] = useState(false),
    [access, show] = useState<Access>(),
    [offset, page] = useState(0),
    [confirm, ask] = useState<{
      label: string;
      detail: string;
      task: () => Promise<void>;
    }>(),
    [note, tell] = useState("");
  const eligible = albums.filter((a) => !a.restricted && !a.sample);
  async function work(fn: () => Promise<void>) {
    if (busy) return;
    wait(true);
    fail("");
    tell("");
    try {
      await fn();
      ask(undefined);
    } catch (e) {
      fail(explain(e));
    } finally {
      wait(false);
    }
  }
  async function load(n = 0) {
    const b = await ownerApi<Billing>("billing?offset=" + n);
    set(b);
    page(n);
    return b;
  }
  useEffect(() => {
    void work(async () => {
      const b = await load(),
        q = new URLSearchParams(location.search);
      const order = b.orders.find((o) => !o.closed);
      if (q.has("billing")) {
        q.delete("billing");
        history.replaceState(
          history.state,
          "",
          location.pathname + "?" + q + "#billing",
        );
        if (order && b.mode !== "off") {
          await ownerApi("billing/sync", { id: order.id });
          await load();
          await refresh(true);
        }
      }
      if (location.hash === "#billing")
        document.getElementById("billing")?.scrollIntoView();
    });
  }, [p?.id]);
  if (!p) return null;
  const order = data?.orders.find((o) => !o.closed),
    plan = p.plan && p.plan.until > Date.now() ? p.plan : null;
  const go = async (portal = false, k = sku, album = book) => {
    const { url } = await ownerApi<{ url: string }>(
      portal ? "portal" : "checkout",
      portal
        ? {}
        : {
            sku: k,
            album: k === "event" ? album : undefined,
            policy: policyVersion,
          },
    );
    if (
      new URL(url).origin !==
      (portal ? "https://billing.stripe.com" : "https://checkout.stripe.com")
    )
      throw Error("Unable to verify payment destination.");
    location.assign(url);
  };
  const update = async (what: string) => {
    await api(
      "me/billing/" + what,
      { id: order?.id },
      what === "end" ? { "X-Confirm": "END" } : {},
    );
    await load();
    await refresh(true);
    tell("Billing refreshed.");
  };
  const devices = async () => show(await ownerApi<Access>("access"));
  const remove = (kind: "passkey" | "session", id: string) =>
    ask({
      label: kind === "session" ? "End session" : "Remove passkey",
      detail:
        kind === "session"
          ? "This device will need to sign in again."
          : "This signs out every device. Make sure another saved key works first.",
      task: async () => {
        await ownerApi("sessions/remove", { kind, id });
        if (kind === "passkey") location.reload();
        else await devices();
      },
    });
  const download = async () => {
    const out: Record<string, unknown[]> = {};
    let cursor: string | undefined;
    do {
      const result: { data: Record<string, unknown[]>; next: string | null } =
        await ownerApi("export", { cursor });
      for (const [k, v] of Object.entries(result.data))
        (out[k] ??= []).push(...v);
      cursor = result.next ?? undefined;
    } while (cursor);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(out, null, 2)], { type: "application/json" }),
    );
    a.download = "AlbumDays-account.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  };
  const alert = issue && <p role="alert">{issue}</p>;
  return (
    <section className="memberBlock" id="billing">
      <h2>Plan & storage</h2>
      <div className="serviceLine">
        <b>{plan ? offers[plan.sku].name : "Free"}</b>
        <span>
          {bytes(p.reserved)} of {bytes(plan?.total || 2e9)}
        </span>
      </div>
      <meter
        aria-label="Storage reserved"
        min={0}
        max={plan?.total || 2e9}
        value={Math.min(p.reserved, plan?.total || 2e9)}
      />
      <p>
        {plan?.album
          ? "2 GB for your event album, 1 GB for each other album."
          : bytes(plan?.book || 1e9) + " per album."}{" "}
        Includes Trash and unfinished uploads. Up to 1 GB per file.
      </p>
      {p.restricted && (
        <p role="alert">
          Sharing and uploads are restricted. Downloads are available. Contact
          support to appeal.
        </p>
      )}
      {p.reserved > (plan?.total || 2e9) && (
        <p>
          Over the current allowance. Download and clear files before adding
          more. Your originals are still here.
        </p>
      )}
      {data?.mode === "test" && (
        <p>
          <strong>Stripe sandbox.</strong> Test data only. Never use a real
          payment card.
        </p>
      )}
      {order && (
        <div className="serviceForm">
          <p>
            {offers[order.sku].name} · {price(order.sku)} · {order.status}
            {order.until > 0
              ? " · " +
                (order.cancel || order.sku === "event"
                  ? "Ends "
                  : "Paid through ") +
                when(order.until)
              : ""}
          </p>
          {["past_due", "unpaid", "failed", "incomplete"].includes(
            order.status,
          ) && (
            <p role="alert">
              Payment needs attention. Check your payment method in the billing
              portal.
            </p>
          )}
          {data?.mode !== "off" && (
            <>
              <button
                className="serviceLine"
                disabled={busy}
                onClick={() => work(() => update("sync"))}
              >
                Refresh payment status <ArrowUpRight />
              </button>
              {order.status === "open" ? (
                <>
                  {data?.enabled && (
                    <button
                      className="pill solid"
                      disabled={busy}
                      onClick={() =>
                        work(() => go(false, order.sku, order.album || ""))
                      }
                    >
                      Continue Checkout <ArrowRight />
                    </button>
                  )}
                  <button
                    className="serviceLine"
                    disabled={busy}
                    onClick={() => work(() => update("abandon"))}
                  >
                    Close unpaid Checkout <ArrowUpRight />
                  </button>
                </>
              ) : (
                order.sku !== "event" &&
                order.status !== "opening" && (
                  <button
                    className="serviceLine"
                    disabled={busy}
                    onClick={() =>
                      ask({
                        label: order.cancel
                          ? "Resume renewal"
                          : "Cancel subscription",
                        detail: order.cancel
                          ? "Recurring payments will resume at " +
                            price(order.sku) +
                            "."
                          : "Stop the next renewal. When paid time ends, the free allowance applies. We keep your files.",
                        task: () => update(order.cancel ? "renew" : "cancel"),
                      })
                    }
                  >
                    {order.cancel ? "Resume renewal" : "Cancel subscription"}{" "}
                    <ArrowUpRight />
                  </button>
                )
              )}
              {order.cancel && order.sku !== "event" && (
                <button
                  className="serviceLine"
                  disabled={busy}
                  onClick={() =>
                    ask({
                      label: "End paid access now",
                      detail:
                        "Use this if you need to delete your account before the renewal date. The remaining paid time will end immediately. Contact support separately for any refund request.",
                      task: () => update("end"),
                    })
                  }
                >
                  End now for account deletion <ArrowUpRight />
                </button>
              )}
            </>
          )}
        </div>
      )}
      {!order && data?.enabled && (
        <details>
          <summary>Choose a plan</summary>
          <div className="serviceForm">
            <label>
              Storage plan
              <select
                value={sku}
                onChange={(e) => {
                  choose(e.target.value as Sku);
                  accept(false);
                }}
              >
                {skus.map((k) => (
                  <option key={k} value={k}>
                    {offers[k].name} · {price(k)}
                  </option>
                ))}
              </select>
            </label>
            {sku === "event" && (
              <label>
                Event album
                <select
                  value={book}
                  onChange={(e) => {
                    pick(e.target.value);
                    accept(false);
                  }}
                >
                  <option value="">Select an album</option>
                  {eligible.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <p>
              {offers[sku].gb} GB total · {offers[sku].album} GB{" "}
              {sku === "event"
                ? "for the selected album. One payment for 30 days. No renewal."
                : "per album. Auto-renews at " +
                  price(sku) +
                  " until canceled in Settings."}{" "}
              Billed in USD. After expiry the free limits apply.
            </p>
            <label className="policyCheck">
              <input
                type="checkbox"
                checked={accepted}
                onChange={(e) => accept(e.target.checked)}
              />
              I agree to the{" "}
              <Link className="underline" href="/terms/" target="_blank">
                terms
              </Link>{" "}
              and{" "}
              <Link className="underline" href="/refunds/" target="_blank">
                refund policy
              </Link>
              {sku === "event" ? "." : " and authorize recurring payments."}
            </label>
            <button
              className="pill solid"
              disabled={busy || !accepted || (sku === "event" && !book)}
              onClick={() => work(() => go())}
            >
              Continue to Stripe · {price(sku)} <ArrowUpRight />
            </button>
          </div>
        </details>
      )}
      {data?.portal && (
        <button
          className="serviceLine"
          disabled={busy}
          onClick={() => work(() => go(true))}
        >
          <CreditCard /> Manage plan, invoices and cards <ArrowUpRight />
        </button>
      )}
      {!!data?.payments.length && (
        <details>
          <summary>Payment history</summary>
          {data.payments.map((r) => (
            <div className="caseLetter" key={r.id}>
              {when(r.at)} · {usd(r.amount)} · {r.status}
              {r.refunded ? " · " + usd(r.refunded) + " returned" : ""}
              <small>{r.id}</small>
            </div>
          ))}
          <div className="serviceLinks">
            {offset > 0 && (
              <button
                disabled={busy}
                onClick={() =>
                  work(async () => {
                    await load(offset - 20);
                  })
                }
              >
                Previous
              </button>
            )}
            {data.more && (
              <button
                disabled={busy}
                onClick={() =>
                  work(async () => {
                    await load(offset + 20);
                  })
                }
              >
                Next
              </button>
            )}
          </div>
        </details>
      )}
      <div className="serviceLinks">
        <Link className="underline" href="/pricing/">
          Compare plans
        </Link>
        <Link href="/support/" className="underline">
          Support & requests
        </Link>
        {data?.operator && (
          <Link className="underline" href="/admin/">
            Operations
          </Link>
        )}
      </div>
      {data?.mode === "off" && (
        <small>
          Paid checkout is closed. No payment information is needed.
        </small>
      )}
      <button
        className="serviceLine"
        disabled={busy}
        aria-expanded={!!access}
        onClick={() => (access ? show(undefined) : work(devices))}
      >
        <ShieldCheck /> Passkeys and signed-in devices <ArrowUpRight />
      </button>
      {access && (
        <div>
          {access.keys.map((k, i) => (
            <div className="serviceLine" key={k.id}>
              <span>
                Key {i + 1} · {k.backedUp ? "Synced" : "Device"} ·{" "}
                {when(k.createdAt)} · {k.id.slice(-5)}
              </span>
              {access.keys.length > 1 && (
                <button
                  className="underline"
                  disabled={busy}
                  onClick={() => remove("passkey", k.id)}
                >
                  Remove
                </button>
              )}
            </div>
          ))}
          {access.sessions.map((s) => (
            <div className="serviceLine" key={s.id}>
              <span>
                {s.current ? "This session" : "Signed in"} ·{" "}
                {new Date(s.createdAt).toLocaleString()}
              </span>
              {!s.current && (
                <button
                  disabled={busy}
                  className="underline"
                  onClick={() => remove("session", s.id)}
                >
                  Sign out
                </button>
              )}
            </div>
          ))}
          <details className="personalHistory">
            <summary>Recent security activity</summary>
            <p>
              Up to 20 recent changes, newest first. Times are local to this
              device.
            </p>
            {access.recent?.length ? (
              <ol>
                {access.recent.map(({ action, at }, i) => (
                  <li key={i}>
                    <span>{action}</span>
                    <time dateTime={new Date(at).toISOString()}>
                      {new Date(at).toLocaleString(undefined, {
                        dateStyle: "medium",
                        timeStyle: "short",
                      })}
                    </time>
                  </li>
                ))}
              </ol>
            ) : (
              <small>No recent activity recorded.</small>
            )}
            <p>
              If something looks unfamiliar, sign out other sessions and remove
              any passkeys you don’t recognize. Save a new recovery code.
            </p>
          </details>
        </div>
      )}
      <button
        className="serviceLine"
        disabled={busy}
        onClick={() => work(download)}
      >
        Download account data <ArrowUpRight />
      </button>
      <small>
        Private JSON with profile, requests, billing and security history.
        Export your library separately for photos and videos.
      </small>
      <details>
        <summary>Account reference</summary>
        <code className="caseCode">{p.id}</code>
      </details>
      {note && <p aria-live="polite">{note}</p>}
      {!confirm && alert}
      {confirm && (
        <Dialog
          title={confirm.label}
          close={() => {
            fail("");
            ask(undefined);
          }}
          busy={busy}
        >
          <div className="serviceForm">
            <p>{confirm.detail}</p>
            {alert}
            <button
              className="pill solid"
              disabled={busy}
              onClick={() => work(confirm.task)}
            >
              {confirm.label} <ArrowRight />
            </button>
          </div>
        </Dialog>
      )}
    </section>
  );
}
