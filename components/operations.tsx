"use client";
import { useState, useEffect, useRef } from "react";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { ownerApi } from "./cloud";
import { explain, Thread } from "./cases";
import { bytes } from "./model";
import { Dialog } from "./ui";
import { usd } from "./plans";
import Link from "next/link";
type Panel = {
  role: string;
  mode: string;
  capacity: { originals: number; previews: number; committed: number };
  health: { completed: number; blocked: number; failures: number };
  controls: Record<string, number>;
  counts: Record<string, number>;
  views: string[];
};
type Row = Record<string, number | string | null>;
type Change = {
  action: string;
  label: string;
  id?: string;
  revision?: number;
  value?: boolean;
  finance?: boolean;
};
function format(key: string, val: string | number | null) {
  if (val === null) return "None";
  if (typeof val === "number") {
    if (
      [
        "window",
        "createdAt",
        "created",
        "checked",
        "until",
        "updated",
        "at",
      ].includes(key)
    )
      return val ? new Date(val).toLocaleString() : "None";
    if (
      [
        "restricted",
        "uploadsPaused",
        "review",
        "active",
        "cancel",
        "closed",
      ].includes(key)
    )
      return val ? "Yes" : "No";
    if (key === "reserved") return bytes(val);
    if (["amount", "refunded"].includes(key)) return usd(val);
  }
  return String(val);
}
export function Operations() {
  const [panel, set] = useState<Panel>(),
    [view, tab] = useState(""),
    [data, display] = useState<{ rows: Row[]; more: boolean }>(),
    [error, fail] = useState(""),
    [busy, wait] = useState(false),
    [search, query] = useState(""),
    [offset, paging] = useState(0),
    [thread, read] = useState(""),
    [action, confirm] = useState<Change>(),
    [reason, write] = useState(""),
    [saved, say] = useState("");
  const input = useRef<HTMLInputElement>(null);
  // An old response must never reopen records after a lock, or populate
  // the wrong tab if the operator switches sections during a refresh.
  const generation = useRef(0);
  async function load(v = view, filter = search, start = offset) {
    const ticket = ++generation.current;
    wait(true);
    fail("");
    display(undefined);
    read("");
    tab(v);
    query(filter);
    paging(start);
    try {
      const p = await ownerApi<Panel>("admin");
      if (ticket !== generation.current) return;
      set(p);
      const page = v || (p.views.includes("cases") && "cases") || p.views[0];
      tab(page);
      const result = await ownerApi<{ rows: Row[]; more: boolean }>(
        "admin/list",
        { view: page, search: filter, offset: start },
      );
      if (ticket === generation.current) display(result);
    } catch (e) {
      if (ticket !== generation.current) return;
      fail(explain(e));
      set(undefined);
    } finally {
      if (ticket === generation.current) wait(false);
    }
  }
  useEffect(() => {
    void load();
    const clear = () => {
      ++generation.current;
      wait(false);
      say("");
      query("");
      paging(0);
      tab("");
      set(undefined);
      display(undefined);
      read("");
      confirm(undefined);
      write("");
      fail("Session locked. Sign in again to continue.");
    };
    const t = setTimeout(clear, 600000);
    const chan =
      typeof BroadcastChannel === "function"
        ? new BroadcastChannel("albumdays-cloud")
        : null;
    if (chan)
      chan.onmessage = (e) => {
        if (e.data === "logout") clear();
      };
    window.addEventListener("pagehide", clear);
    return () => {
      ++generation.current;
      clearTimeout(t);
      chan?.close();
      window.removeEventListener("pagehide", clear);
    };
  }, []);
  async function apply() {
    if (!action || busy) return;
    const ticket = ++generation.current;
    wait(true);
    fail("");
    say("");
    try {
      const { finance, label, ...a } = action;
      await ownerApi("admin/" + (finance ? "finance" : "change"), {
        ...a,
        reason,
      });
      if (ticket !== generation.current) return;
      say("Recorded · " + label);
      confirm(undefined);
      write("");
      await load();
    } catch (e) {
      if (ticket === generation.current) fail(explain(e));
    } finally {
      if (ticket === generation.current) wait(false);
    }
  }
  const safety = panel && ["safety", "admin"].includes(panel.role),
    finance = panel && ["finance", "admin"].includes(panel.role);
  const actionFor = (r: Row) => {
    const id = String(r.id),
      actions: Change[] = [];
    if (view === "users" && safety)
      actions.push(
        {
          id,
          action: r.restricted ? "release" : "restrict",
          label: r.restricted
            ? "Restore account access"
            : "Restrict uploads and sharing",
        },
        { id, action: "signout", label: "Sign out all devices" },
      );
    if (view === "albums" && safety)
      actions.push(
        {
          id,
          action: r.restricted ? "unfreeze" : "freeze",
          label: r.restricted
            ? "Restore album access"
            : "Freeze uploads and sharing",
        },
        { id, action: "revoke", label: "Revoke all invitations" },
      );
    if (view === "cases" && r.media && safety)
      actions.push({
        id: String(r.media),
        action: "quarantine",
        label: "Hide matching files from guests",
      });
    if (view === "holds" && safety)
      actions.push({
        id,
        action: "clear-hold",
        label: "Release matching files",
      });
    if (view === "storage" && panel?.role === "admin")
      actions.push({ id, action: "retry", label: "Schedule storage retry" });
    if (view === "orders" && finance) {
      actions.push({
        id,
        finance: true,
        action: "sync",
        label: "Reconcile with Stripe",
      });
      if (!r.closed && !r.cancel && r.sku !== "event")
        actions.push({
          id,
          finance: true,
          action: "cancel",
          label: "Cancel at renewal",
        });
    }
    if (
      view === "payments" &&
      finance &&
      ["paid", "partial"].includes(String(r.status))
    )
      actions.push({
        id,
        action: "refund",
        finance: true,
        label: "Refund " + usd(Number(r.amount) - Number(r.refunded)),
      });
    return actions.filter((a) => !a.finance || panel?.mode !== "off");
  };
  const alert = error && <p role="alert">{error}</p>;
  if (!panel)
    return (
      <div className="serviceForm">
        {busy ? (
          <p role="status">Checking access…</p>
        ) : (
          <>
            {alert}
            <Link className="underline" href="/library/?view=settings">
              Open your account
            </Link>
            <button className="pill outline" onClick={() => load()}>
              Check access
            </button>
          </>
        )}
      </div>
    );
  return (
    <div className="opsBoard">
      <div className="serviceLinks">
        <span>
          {panel.role} · Payments {panel.mode}
        </span>
        <button className="underline" disabled={busy} onClick={() => load()}>
          Refresh
        </button>
      </div>
      <dl className="opsMetrics">
        {Object.entries(panel.counts).map(([label, n]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{n}</dd>
          </div>
        ))}
      </dl>
      <div className="opsHealth">
        {(
          [
            ["Originals", panel.capacity.originals, 8],
            ["Previews", panel.capacity.previews, 4],
            [
              "Combined R2",
              panel.capacity.originals + panel.capacity.previews,
              9,
            ],
          ] as const
        ).map(([title, size, max]) => (
          <label key={title}>
            {title} · {bytes(size)} / {max} GB
            <meter min={0} max={max * 1e9} value={size} />
          </label>
        ))}
      </div>
      <p>
        Reserved for purchases · {bytes(panel.capacity.committed)}. Maintenance
        ·{" "}
        {panel.health.completed
          ? new Date(panel.health.completed).toLocaleString()
          : "No heartbeat"}{" "}
        · {panel.health.failures} failed runs · {panel.health.blocked} stuck
        files
      </p>
      {panel.role === "admin" && (
        <details>
          <summary>Emergency controls</summary>
          <p>
            Pausing uploads leaves downloads available. Pausing sharing suspends
            guest access until resumed. Already open Stripe sessions must be
            expired separately.
          </p>
          {["registration", "uploads", "sharing", "checkout"].map((k) => (
            <button
              key={k}
              className="serviceLine"
              onClick={() =>
                confirm({
                  action: k,
                  label: (panel.controls[k] ? "Pause " : "Resume ") + k,
                  revision: panel.controls.revision,
                  value: !panel.controls[k],
                })
              }
            >
              {panel.controls[k] ? "Pause " : "Resume "}
              {k}
              <ArrowUpRight />
            </button>
          ))}
        </details>
      )}
      <nav aria-label="Operations sections" className="opsTabs">
        {panel.views.map((v) => (
          <button
            key={v}
            disabled={busy}
            aria-pressed={view === v}
            onClick={() => {
              say("");
              void load(v, "", 0);
            }}
          >
            {v}
          </button>
        ))}
      </nav>
      <form
        className="opsLookup"
        onSubmit={(e) => {
          e.preventDefault();
          void load(view, input.current?.value.trim() || "", 0);
        }}
      >
        <input
          key={view}
          ref={input}
          aria-label="Exact reference, action or status"
          defaultValue={search}
          placeholder="Reference or status"
          maxLength={120}
        />
        <button className="pill outline" disabled={busy}>
          Find <ArrowRight />
        </button>
      </form>
      {saved && <p role="status">{saved}</p>}
      {!action && alert}
      {!data ? (
        <p>Loading…</p>
      ) : !data.rows.length ? (
        <p>No matching records.</p>
      ) : (
        data.rows.map((r, i) => (
          <details key={view + "-" + i + "-" + String(r.id || r.seq || r.kind)}>
            <summary>
              {String(r.category || r.action || r.kind || r.sku || r.id)} ·{" "}
              {String(
                r.status ||
                  (r.restricted
                    ? "Restricted"
                    : (r.total ??
                      format(
                        r.at ? "at" : "reserved",
                        r.at ?? r.reserved ?? r.size,
                      ))),
              )}
            </summary>
            <dl className="opsFields">
              {Object.entries(r).map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{format(k, v)}</dd>
                </div>
              ))}
            </dl>
            {view === "cases" && (
              <button
                className="serviceLine"
                onClick={() => read(String(r.id))}
              >
                Read and respond <ArrowUpRight />
              </button>
            )}
            {actionFor(r).map((a) => (
              <button
                key={a.action}
                className="serviceLine"
                onClick={() => {
                  fail("");
                  confirm(a);
                }}
              >
                {a.label}
                <ArrowUpRight />
              </button>
            ))}
          </details>
        ))
      )}
      <div className="serviceLinks">
        {offset > 0 && (
          <button
            disabled={busy}
            className="pill outline"
            onClick={() => load(view, search, offset - 20)}
          >
            Previous
          </button>
        )}
        {data?.more && (
          <button
            disabled={busy}
            className="pill outline"
            onClick={() => load(view, search, offset + 20)}
          >
            Next
          </button>
        )}
      </div>
      {thread && (
        <Dialog
          title="Request"
          close={() => {
            read("");
            void load();
          }}
        >
          <Thread staff id={thread} />
        </Dialog>
      )}
      {action && (
        <Dialog
          title={action.label}
          busy={busy}
          close={() => {
            write("");
            confirm(undefined);
            fail("");
          }}
        >
          <form
            className="serviceForm"
            onSubmit={(e) => {
              e.preventDefault();
              void apply();
            }}
          >
            <p>{action.id || "This affects everyone using AlbumDays."}</p>
            {["quarantine", "clear-hold"].includes(action.action) && (
              <p>
                This affects files with the same content in this library. Host
                approval settings stay in place.
              </p>
            )}
            {action.action === "refund" && (
              <p>
                A refund returns the remaining payment. Review the subscription
                separately to prevent another renewal.
              </p>
            )}
            <label>
              Reason for the audit log
              <textarea
                data-focus
                rows={3}
                required
                minLength={6}
                maxLength={180}
                value={reason}
                onChange={(e) => write(e.target.value)}
              />
            </label>
            <small>Use a case reference. Leave out personal details.</small>
            {alert}
            <button
              className="pill solid"
              disabled={busy || reason.trim().length < 6}
            >
              Confirm action <ArrowRight />
            </button>
          </form>
        </Dialog>
      )}
    </div>
  );
}
