"use client";
import { useEffect, useState, useRef } from "react";
import { ArrowUpRight, ArrowRight, Flag, Check } from "lucide-react";
import { api, guestPath, CloudError } from "./cloud";
import { categories, type Ticket, type Letter } from "./plans";
import { useStore } from "./store";
import { Dialog } from "./ui";
import Link from "next/link";
export const explain = (e: unknown) =>
  e instanceof Error ? e.message : "Please try again.";
const date = (t: number) => new Date(t).toLocaleString();
const guidance =
  "Leave out card numbers, passkeys, recovery codes and invitation links. Never send a copy of harmful content.";
function Coverage({ guest = false }: { guest?: boolean }) {
  const [open, set] = useState<boolean>();
  useEffect(() => {
    let disposed = false;
    api<{ staffed: boolean }>("support/availability")
      .then((r) => {
        if (!disposed) set(r.staffed);
      })
      .catch(() => {
        if (!disposed) set(false);
      });
    return () => {
      disposed = true;
    };
  }, []);
  if (open === true) return null;
  return (
    <aside className="pilotNotice">
      <strong>Support during the free pilot</strong>
      <p>
        {open === false
          ? "Requests are saved, but no one is monitoring this inbox right now."
          : "You can save a request here. A reply isn’t guaranteed."}{" "}
        For urgent concerns, contact the host directly.
      </p>
      {!guest && (
        <div className="serviceLinks">
          <Link href="/help/">
            Troubleshoot a problem <ArrowUpRight />
          </Link>
          <Link href="/library/?view=settings#transfer">
            Manage access and backups <ArrowUpRight />
          </Link>
        </div>
      )}
    </aside>
  );
}
type Conversation = { ticket: Ticket; messages: Letter[] };
export function Thread({
  id,
  secret,
  staff = false,
  changed,
}: {
  id?: string;
  secret?: string;
  staff?: boolean;
  changed?: () => void;
}) {
  const [data, set] = useState<Conversation>(),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [text, write] = useState("");
  async function load(post = false, close = false) {
    wait(true);
    fail("");
    try {
      const result = await api<Conversation>(
        staff
          ? "me/admin/thread"
          : secret
            ? "support/thread"
            : "me/tickets/reply",
        {
          id,
          secret,
          ...(post
            ? {
                text: text.trim() || undefined,
                close,
                version: data?.ticket.version,
              }
            : {}),
        },
      );
      set(result);
      if (post) {
        write("");
        changed?.();
      }
    } catch (e) {
      if (e instanceof CloudError && [401, 403, 404].includes(e.status))
        set(undefined);
      fail(explain(e));
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    void load();
  }, []);
  return (
    <div className="serviceForm">
      {data && (
        <>
          <h3>
            {data.ticket.category} · {data.ticket.status}
          </h3>
          {data.messages.map((m, i) => (
            <article className="caseLetter" key={i}>
              <small>
                {m.staff ? "AlbumDays" : staff ? "Sender" : "You"} ·{" "}
                {date(m.at)}
              </small>
              <p>{m.body}</p>
            </article>
          ))}
          <label>
            Reply
            <textarea
              value={text}
              onChange={(e) => write(e.target.value)}
              maxLength={1600}
              rows={3}
            />
          </label>
          <small>{guidance}</small>
          <div className="serviceLinks">
            <button
              className="pill solid"
              disabled={busy || text.trim().length < 8}
              onClick={() => load(true)}
            >
              {data.ticket.status === "closed"
                ? "Reopen and reply"
                : "Send reply"}{" "}
              <ArrowRight />
            </button>
            {data.ticket.status !== "closed" && (
              <button
                className="underline"
                disabled={busy || (!!text.trim() && text.trim().length < 8)}
                onClick={() => load(true, true)}
              >
                {text.trim() ? "Reply and close" : "Close request"}
              </button>
            )}
          </div>
        </>
      )}
      <button className="serviceLine" disabled={busy} onClick={() => load()}>
        Refresh conversation <ArrowUpRight />
      </button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
export function CaseForm({
  guest = false,
  owner = false,
  done,
}: {
  guest?: boolean;
  owner?: boolean;
  done?: () => void;
}) {
  const [category, choose] = useState<string>(
      guest ? "Report abuse" : "Technical help",
    ),
    [text, write] = useState(""),
    [token, challenge] = useState(""),
    [secret, save] = useState(""),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [sent, confirm] = useState(false),
    [copyNote, copied] = useState(""),
    [album, select] = useState(""),
    [media, pick] = useState("");
  const albums = useStore((s) => s.albums),
    files = useStore((s) => s.media);
  const visible = files.filter(
    (x) =>
      x.remote &&
      (guest ? !guestPath().endsWith("/upload/") : x.album === album),
  );
  const issued = useRef(0);
  const start = async () => {
    challenge("");
    try {
      const result = await api<{ token: string }>("support/challenge");
      await new Promise((r) => setTimeout(r, 1100));
      issued.current = Date.now();
      challenge(result.token);
      return result.token;
    } catch (e) {
      fail(explain(e));
    }
  };
  useEffect(() => {
    if (!guest && !owner) void start();
  }, [guest, owner]);
  if (sent)
    return (
      <div className="serviceForm">
        <p role="status">
          <Check aria-hidden /> Request received.
        </p>
        {secret ? (
          <>
            <p>
              Save this private code now. Enter it under Track a request on the
              Support page to read replies. Anyone with it can read this
              conversation.
            </p>
            <code className="caseCode">{secret}</code>
            <div className="serviceLinks">
              <button
                className="underline"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(secret);
                    copied("Request code copied.");
                  } catch {
                    copied("Select and copy the code above.");
                  }
                }}
              >
                Copy private code
              </button>
              <span role="status">{copyNote}</span>
            </div>
            <Link href="/support/" className="underline">
              Go to support
            </Link>
          </>
        ) : (
          <button
            className="serviceLine"
            onClick={() => {
              confirm(false);
              write("");
              select("");
              pick("");
            }}
          >
            Start another request <ArrowUpRight />
          </button>
        )}
      </div>
    );
  return (
    <form
      className="serviceForm"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        wait(true);
        fail("");
        try {
          const path = guest
            ? guestPath() + "report"
            : owner
              ? "me/tickets"
              : "support/create";
          const trap = new FormData(e.currentTarget).get("website");
          const validToken =
            !guest && !owner && Date.now() - issued.current > 550000
              ? await start()
              : token;
          if (!owner && !guest && !validToken) return;
          const res = await api<{ secret: string }>(path, {
            category,
            text,
            trap,
            album: album || undefined,
            media: media || undefined,
            token: validToken || undefined,
          });
          save(res.secret);
          confirm(true);
          done?.();
        } catch (e) {
          fail(explain(e));
          if (!guest && !owner) void start();
        } finally {
          wait(false);
        }
      }}
    >
      <label>
        What do you need help with?
        <select value={category} onChange={(e) => choose(e.target.value)}>
          {categories.map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </label>
      {owner && albums.length > 0 && (
        <label>
          Album
          <select
            value={album}
            onChange={(e) => {
              select(e.target.value);
              pick("");
            }}
          >
            <option value="">No album selected</option>
            {albums.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {!!visible.length && (
        <label>
          File
          <select value={media} onChange={(e) => pick(e.target.value)}>
            <option value="">No specific file</option>
            {visible.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name} · {x.by}
              </option>
            ))}
          </select>
        </label>
      )}
      <input
        name="website"
        hidden
        tabIndex={-1}
        aria-hidden
        autoComplete="off"
      />
      <label>
        Details
        <textarea
          required
          rows={5}
          minLength={8}
          maxLength={1600}
          value={text}
          onChange={(e) => write(e.target.value)}
        />
      </label>
      <small>
        {guest
          ? "We attach this album’s reference. Your report is private from the host. "
          : ""}
        {guidance}
      </small>
      <button
        className="pill solid"
        disabled={
          busy || text.trim().length < 8 || (!guest && !owner && !token)
        }
      >
        {busy ? "Sending…" : "Send request"} <ArrowRight />
      </button>
      {error && <p role="alert">{error}</p>}
      {!guest && !owner && !token && error && (
        <button
          type="button"
          className="underline"
          onClick={() => {
            fail("");
            void start();
          }}
        >
          Retry verification
        </button>
      )}
    </form>
  );
}
export function Report() {
  const [open, set] = useState(false);
  return (
    <div className="reportLink">
      <button onClick={() => set(true)}>
        <Flag />
        Report this album
      </button>
      <Link href="/privacy/">Privacy</Link>
      <Link href="/acceptable-use/">Sharing rules</Link>
      {open && (
        <Dialog
          title="Report this album"
          close={() => set(false)}
          type="reportSheet"
        >
          <Coverage guest />
          <CaseForm guest />
        </Dialog>
      )}
    </div>
  );
}
export function Support() {
  const identity = useStore((s) => s.profile?.id);
  return <SupportForAccount key={identity || "public"} />;
}
function SupportForAccount() {
  const { ready, profile } = useStore(),
    [tickets, set] = useState<Ticket[]>([]),
    [more, next] = useState<string | null>(null),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [code, write] = useState(""),
    [secret, open] = useState(""),
    [id, pick] = useState("");
  const seq = useRef(0);
  async function refresh(append = false) {
    const stamp = ++seq.current;
    if (!profile) return;
    wait(true);
    fail("");
    try {
      const page = await api<{ items: Ticket[]; next: string | null }>(
        "me/tickets" +
          (append && more ? "?before=" + encodeURIComponent(more) : ""),
      );
      if (stamp !== seq.current) return;
      set((old) =>
        Array.from(
          new Map(
            [...(append ? old : []), ...page.items].map((x) => [x.id, x]),
          ).values(),
        ),
      );
      next(page.next);
    } catch (e) {
      if (stamp === seq.current) {
        if (e instanceof CloudError && e.status === 401) {
          set([]);
          pick("");
          next(null);
        }
        fail(explain(e));
      }
    } finally {
      if (stamp === seq.current) wait(false);
    }
  }
  useEffect(() => {
    void refresh();
  }, [profile?.id]);
  return (
    <>
      <Coverage />
      <div className="serviceSplit">
        <section>
          <h2>Send a request</h2>
          {ready ? (
            <CaseForm
              key={profile?.id || "public"}
              owner={!!profile}
              done={refresh}
            />
          ) : (
            <p>Opening…</p>
          )}
        </section>
        <section>
          <h2>Track a request</h2>
          <p>
            Check back here for replies. We don’t send email. If you’re in
            immediate danger, contact local emergency services.
          </p>
          {tickets.map((t) => (
            <button
              key={t.id}
              className="serviceLine"
              aria-expanded={id === t.id}
              onClick={() => {
                pick(id === t.id ? "" : t.id);
                open("");
              }}
            >
              {t.category} · {t.status} ·{" "}
              {new Date(t.updated).toLocaleDateString()} <ArrowUpRight />
            </button>
          ))}
          {more && (
            <button
              className="underline"
              disabled={busy}
              onClick={() => refresh(true)}
            >
              Show older requests
            </button>
          )}
          {error && <p role="alert">{error}</p>}
          <form
            className="serviceForm"
            onSubmit={(e) => {
              e.preventDefault();
              open(code.trim());
              pick("");
              write("");
            }}
          >
            <label>
              Private request code
              <input
                type="password"
                value={code}
                onChange={(e) => write(e.target.value)}
                required
                autoComplete="off"
              />
            </label>
            <button className="pill outline">
              Open request <ArrowRight />
            </button>
          </form>
          {(id || secret) && (
            <Thread
              key={id || secret}
              id={id || undefined}
              secret={secret || undefined}
              changed={refresh}
            />
          )}
        </section>
      </div>
    </>
  );
}
