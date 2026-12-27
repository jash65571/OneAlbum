"use client";
import { useState, useRef } from "react";
import {
  ArrowRight,
  KeyRound,
  ArrowUpRight,
  CloudUpload,
  Download,
  LogOut,
} from "lucide-react";
import { Membership } from "./billing";
import { Dialog } from "./ui";
import { Roll, Book } from "./print";
import { archiveSite, base, cloud, upgradeOrigin } from "./data";
import { demos, examples, bytes } from "./model";
import { CloudError, passkey, api, ownerApi } from "./cloud";
import { modal, notify, useStore, refresh, signOut } from "./store";
const describe = (e: unknown) =>
  e instanceof CloudError
    ? e.message
    : e instanceof Error && e.name === "Error"
      ? e.message
      : "Passkey canceled or unavailable. Try a different device or use a recovery code.";
function Keys({ close }: { close?: () => void }) {
  const [busy, run] = useState(false),
    [error, fail] = useState(""),
    [recover, set] = useState(false),
    [code, write] = useState("");
  async function open(mode: "create" | "signin" | "recover") {
    run(true);
    fail("");
    try {
      await passkey(mode, code);
      await refresh(true);
      if (!useStore.getState().profile)
        throw Error("Sign-in could not be confirmed. Sign in again.");
      if (useStore.getState().modal !== "create") close?.();
      if (mode === "create")
        notify("Library created. Save a recovery code in Settings.");
      if (mode === "recover")
        notify("Account recovered. Save a new recovery code in Settings.");
    } catch (e) {
      fail(describe(e));
    } finally {
      run(false);
    }
  }
  return (
    <div className="accountKeys">
      <p>
        {recover
          ? "Enter the single-use code you saved in Settings. This replaces previous passkeys and signs out other devices. Save a new recovery code once you’re in."
          : "Use a passkey to open your library on your devices. Your photos stay private until you share them."}
      </p>
      {recover ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void open("recover");
          }}
        >
          <input
            type="password"
            autoComplete="off"
            aria-label="Recovery code"
            placeholder="Recovery code"
            value={code}
            onChange={(e) => write(e.target.value)}
            required
          />
          <button disabled={busy || !code.trim()} className="pill solid">
            Recover library <ArrowRight />
          </button>
        </form>
      ) : (
        <>
          <button
            className="pill solid"
            data-focus
            disabled={busy}
            onClick={() => open("signin")}
          >
            <KeyRound />
            <Roll text="Sign in with a passkey" />
          </button>
          <button
            className="pill outline"
            disabled={busy}
            onClick={() => open("create")}
          >
            <Roll text="Create an account" />
            <ArrowRight />
          </button>
        </>
      )}
      <small>
        By creating an account you agree to our{" "}
        <a className="underline" href={base + "/terms/"}>
          terms
        </a>{" "}
        and{" "}
        <a className="underline" href={base + "/acceptable-use/"}>
          sharing rules
        </a>
        . See{" "}
        <a className="underline" href={base + "/privacy/"}>
          privacy
        </a>
        .
      </small>
      <button
        className="accountText"
        disabled={busy}
        onClick={() => {
          set(!recover);
          fail("");
        }}
      >
        {recover ? "Back to sign in" : "Use a recovery code"}
      </button>
      {error && <p role="alert">{error}</p>}
      {busy && <small role="status">Waiting for your device…</small>}
    </div>
  );
}
export function SignIn({
  inline = false,
  close,
}: {
  inline?: boolean;
  close?: () => void;
}) {
  const art = (
    <div className="accountArt" aria-hidden="true">
      {[1, 0].map((i) => (
        <Book
          key={i}
          a={demos[i]}
          item={examples.find((x) => x.album === demos[i].id)}
        />
      ))}
    </div>
  );
  if (inline)
    return (
      <div className="accountStart">
        {art}
        <div>
          <h1>Your albums</h1>
          <Keys />
        </div>
      </div>
    );
  return (
    <Dialog title="Your albums" close={close} type="accountSheet" artwork={art}>
      <Keys close={close} />
    </Dialog>
  );
}
export function AccountSettings() {
  const media = useStore((s) => s.media),
    trash = useStore((s) => s.trash);
  const files = [...media, ...trash].filter((m) => m.remote);
  const copies = files.filter((m) => m.mirrored).length;
  const issues = files.filter((m) => m.failed).length;
  const profile = useStore((s) => s.profile);
  const [busy, run] = useState(false),
    [message, tell] = useState(""),
    [code, setCode] = useState(""),
    [pending, confirm] = useState(""),
    [cancel, setCancel] = useState(""),
    [file, choose] = useState<File>(),
    [label, summary] = useState("");
  const input = useRef<HTMLInputElement>(null);
  async function task(fn: () => Promise<void>) {
    if (busy) return;
    run(true);
    tell("");
    try {
      await fn();
    } catch (e) {
      tell(describe(e));
    } finally {
      run(false);
      confirm("");
    }
  }
  const pick = async (f: File) => {
    choose(undefined);
    const { manifest: m } = await (
      await import("./migrate")
    ).readBackup(f, tell);
    tell(
      m.format === "AlbumDays/2"
        ? "Verified all files and library details. Nothing imported yet."
        : "Earlier browser backup. File lengths checked. Nothing imported yet.",
    );
    choose(f);
    summary(
      m.albums.length +
        " albums · " +
        m.media.length +
        " files · " +
        bytes(f.size),
    );
  };
  const actions: Record<string, () => Promise<void>> = {
    "Save a recovery code": async () => {
      const r = await ownerApi<{ code: string }>("recovery", {});
      setCode(r.code);
      await refresh(true);
    },
    "Add a passkey": async () => {
      await passkey("add");
      tell("Passkey added.");
    },
    "Sign out other devices": async () => {
      await ownerApi("revoke", {});
      tell("Other sessions closed.");
    },
    "Delete my account": async () => {
      await api("me/delete", {}, { "X-Confirm": "DELETE" });
      await api("auth/sign-out", {}).catch(() => {});
      location.assign(base + "/");
    },
  };
  return (
    <div className="accountTools" id="transfer">
      {cloud && profile && (
        <>
          <div className="row between">
            <h2>Account access</h2>
            <button
              className="row"
              disabled={busy}
              onClick={() => task(signOut)}
            >
              <LogOut size={17} /> Sign out
            </button>
          </div>
          <p>
            {profile.recovery
              ? "You have a recovery code. Creating another replaces the last one."
              : "Save a recovery code now. It’s the only way back if you lose all your passkeys."}
          </p>
          <div className="accountLinks">
            {Object.keys(actions).map((action) => (
              <button
                key={action}
                disabled={busy}
                onClick={() => {
                  setCode("");
                  if (action === "Add a passkey") void task(actions[action]);
                  else confirm(action);
                }}
              >
                {action}
                <ArrowUpRight size={15} />
              </button>
            ))}
          </div>
          {pending && (
            <div className="accountConfirm">
              <p>
                {pending === "Delete my account"
                  ? "Download your files, move all uploads to Trash and empty it first. Wait for storage cleanup. Deleting your account permanently removes your albums, circles and passkeys."
                  : pending === "Save a recovery code"
                    ? "This replaces your previous code. Store the new one somewhere private."
                    : "This will close other signed-in sessions."}
              </p>
              <button
                className="pill outline"
                disabled={busy}
                onClick={() => confirm("")}
              >
                Cancel
              </button>
              <button
                className="pill solid"
                disabled={busy}
                onClick={() => task(actions[pending])}
              >
                {pending}
              </button>
            </div>
          )}
          {code && (
            <div className="accountConfirm">
              <p>
                This code opens your library once. Save it now in your password
                manager. Never share it.
              </p>
              <code>{code}</code>
              <button className="underline" onClick={() => setCode("")}>
                I saved it
              </button>
            </div>
          )}
          <Membership />
          {files.length > 0 && (
            <details className="incomplete">
              <summary>
                Original backups · {copies} of {files.length}
              </summary>
              <p>
                {copies === files.length
                  ? "All published originals have a second private copy."
                  : "The next storage checks will retry missing copies."}{" "}
                Permanent deletion removes both copies. Keep your own downloads
                too.
              </p>
              {issues > 0 && (
                <p>
                  {issues} without a preview. Open the file on another device to
                  try creating one.
                </p>
              )}
            </details>
          )}
          <h2>Keep an offline copy</h2>
          <p>
            Save albums, circles, original files, private notes and Trash in one
            backup. Keep it somewhere secure. Anyone with the file can read it.
            Invitations and account credentials stay out of the backup.
          </p>
          <button
            className="pill outline"
            disabled={busy || !!profile.pending.length}
            onClick={() =>
              task(async () => {
                await (await import("./migrate")).exportCloud(tell);
              })
            }
          >
            <Download size={17} />
            Export library
          </button>
          {profile.pending.length > 0 && (
            <p>Finish or discard pending uploads to export your library.</p>
          )}
          {profile.pending.length > 0 && (
            <details className="incomplete">
              <summary>Unfinished uploads</summary>
              <p>
                To resume, choose the original file again on the same device.
                Transfers expire after 24 hours of inactivity. Cancel only if
                you want to discard the unfinished copy.
              </p>
              {profile.pending.map((job) => (
                <div key={job.id} className="row between">
                  <p>
                    {job.album} · {job.name} · {bytes(job.size)}
                  </p>
                  {cancel === job.id ? (
                    <div className="row">
                      <button
                        className="underline"
                        onClick={() => setCancel("")}
                      >
                        Keep
                      </button>
                      <button
                        className="underline"
                        disabled={busy}
                        onClick={() =>
                          task(async () => {
                            await ownerApi("cancel", { id: job.id });
                            setCancel("");
                            await refresh(true);
                            tell(
                              "Transfer canceled. Reserved space will return after cleanup.",
                            );
                          })
                        }
                      >
                        Discard transfer
                      </button>
                    </div>
                  ) : (
                    <button
                      className="underline"
                      disabled={busy}
                      onClick={() => setCancel(job.id)}
                    >
                      Cancel upload
                    </button>
                  )}
                </div>
              ))}
            </details>
          )}
        </>
      )}
      <h2>{cloud ? "Verify or restore a backup" : "Move your library"}</h2>
      {cloud ? (
        <>
          <p>
            Choose a backup to check it before importing. You can also export
            from your{" "}
            <a
              className="underline"
              href={archiveSite + "/library/?view=settings&legacy=1#transfer"}
              target="_blank"
              rel="noreferrer"
            >
              original browser library
            </a>
            . Restoring applies your saved preferences and keeps existing cloud
            albums. Each new export restores as a separate copy.
          </p>
          <input
            ref={input}
            hidden
            type="file"
            accept=".albumdays"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void task(() => pick(f));
            }}
          />
          {file ? (
            <div className="accountConfirm">
              <p>
                {label}. Import into this account? Existing cloud albums are
                kept.
              </p>
              <button
                className="pill outline"
                disabled={busy}
                onClick={() => choose(undefined)}
              >
                Cancel
              </button>
              <button
                className="pill solid"
                disabled={busy}
                onClick={() =>
                  task(async () => {
                    await (await import("./migrate")).migrate(file, tell);
                    choose(undefined);
                  })
                }
              >
                Import library
              </button>
            </div>
          ) : (
            <button
              className="pill outline"
              disabled={busy}
              onClick={() => input.current?.click()}
            >
              <CloudUpload />
              Choose backup
            </button>
          )}
        </>
      ) : (
        <>
          <p>
            Save a private copy of all your files and settings, including Trash.
            Keep this file secure. Exporting leaves your originals here.
          </p>
          <button
            className="pill outline"
            disabled={busy}
            onClick={() =>
              task(async () => {
                await (await import("./migrate")).backup(tell);
              })
            }
          >
            <Download />
            Export library
          </button>
          {upgradeOrigin && (
            <a
              href={upgradeOrigin + base + "/library/?view=settings"}
              className="underline"
            >
              Open cloud settings
            </a>
          )}
        </>
      )}
      <p role="status">{message || (busy ? "Working…" : "")}</p>
    </div>
  );
}
