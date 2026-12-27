"use client";
import { useRef, useState, useEffect } from "react";
import { QRCodeCanvas } from "qrcode.react";
import { Download, Share2, Copy, ArrowDownRight } from "lucide-react";
import { base, site, kit } from "./data";
import { PrintProof } from "./print-proof";
import { signal } from "./signal";

function CopyText({
  value,
  children = "Copy text",
  share = false,
}: {
  value: string;
  children?: string;
  share?: boolean;
}) {
  const [status, set] = useState("");
  useEffect(() => set(""), [value]);
  async function click() {
    try {
      if (share && navigator.share)
        await navigator.share({ url: value, title: "AlbumDays" });
      else await navigator.clipboard.writeText(value);
      signal(share ? "recommend" : "copy");
      set(share && typeof navigator.share === "function" ? "Shared" : "Copied");
    } catch (e) {
      if ((e as Error).name !== "AbortError")
        set("Select and copy the text below");
    }
  }
  return (
    <div>
      <button className="pill outline" onClick={click}>
        {share ? <Share2 /> : <Copy />} {children}
      </button>
      <div role="status">{status}</div>
      {status.startsWith("Select") && (
        <textarea
          readOnly
          aria-label="Copy manually"
          onFocus={(e) => e.target.select()}
          value={value}
        />
      )}
    </div>
  );
}
export function Recommendation({
  slug,
  label = "Share the field guide",
}: {
  slug: string;
  label?: string;
}) {
  return (
    <CopyText
      share
      value={site + "/guides/" + (slug ? slug + "/" : "") + "?via=friend"}
    >
      {label}
    </CopyText>
  );
}
function Sign() {
  const [link, set] = useState(""),
    [head, name] = useState("Through your eyes"),
    [line, caption] = useState("Scan to share a favorite photo"),
    [ink, tone] = useState("ink"),
    [message, error] = useState("");
  const code = useRef<HTMLCanvasElement>(null);
  let address = "";
  try {
    const u = new URL(link.trim());
    if (
      u.protocol === "https:" &&
      !u.username &&
      !u.password &&
      u.href.length <= 900 &&
      !/\s/.test(link.trim())
    )
      address = u.href;
  } catch {}
  const colors: Record<string, string[]> = {
    ink: ["#f8f6ed", "#20201f"],
    garden: ["#ebf0e8", "#223b28"],
    rose: ["#f7ebe5", "#67262d"],
    night: ["#1e2a3d", "#fff6e8"],
  };
  const [bg, fg] = colors[ink];
  async function save() {
    if (!address || !code.current) return;
    error("");
    try {
      const c = document.createElement("canvas");
      c.width = 1500;
      c.height = 2100;
      const ctx = c.getContext("2d")!;
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 1500, 2100);
      ctx.fillStyle = fg;
      ctx.textAlign = "center";
      const print = (s: string, y: number, size: number) => {
        ctx.font = "500 " + size + 'px "Inter Variable", Arial';
        ctx.fillText(s, 750, y, 1360);
      };
      print(head, 305, 104);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(code.current, 210, 475, 1080, 1080);
      print(line, 1750, 62);
      const logo = new Image();
      logo.src =
        kit +
        "/svg/albumdays-logo-" +
        (ink === "night" ? "dark" : "light") +
        "-theme.svg";
      await logo.decode();
      const w = 280;
      ctx.drawImage(
        logo,
        (1500 - w) / 2,
        1910,
        w,
        (w * logo.naturalHeight) / logo.naturalWidth,
      );
      const blob = await new Promise<Blob | null>((ok) =>
        c.toBlob(ok, "image/png"),
      );
      if (!blob) throw Error();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "AlbumDays-sign.png";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
      signal("sign");
    } catch {
      error("Unable to save this sign. Try again in another browser.");
    }
  }
  return (
    <div className="jTwo">
      <div className="jInputs">
        <h2>Make a sign.</h2>
        <label>
          Guest link
          <input
            type="url"
            autoCapitalize="off"
            spellCheck={false}
            autoComplete="off"
            autoCorrect="off"
            placeholder="https://"
            value={link}
            onChange={(e) => set(e.target.value)}
            aria-describedby="linkhint"
          />
        </label>
        <small id="linkhint">
          {link && !address
            ? "Use an HTTPS link without login details or spaces, up to 900 encoded characters."
            : address
              ? "Points to " +
                new URL(address).hostname +
                ". Check the destination before printing."
              : "Paste an upload link. It stays on this device."}
        </small>
        <label>
          Heading
          <input
            maxLength={30}
            value={head}
            onChange={(e) => name(e.target.value)}
          />
        </label>
        <label>
          Instruction
          <input
            maxLength={48}
            value={line}
            onChange={(e) => caption(e.target.value)}
          />
        </label>
        <label>
          Paper
          <select value={ink} onChange={(e) => tone(e.target.value)}>
            {Object.keys(colors).map((k) => (
              <option key={k} value={k}>
                {k[0].toUpperCase() + k.slice(1)}
              </option>
            ))}
          </select>
        </label>
        <button
          className="pill solid"
          disabled={!address || !head.trim() || !line.trim()}
          onClick={save}
        >
          <Download /> Save PNG
        </button>
        <small role="status">{message}</small>
      </div>
      <div className="jSign" style={{ background: bg, color: fg }}>
        <strong>{head}</strong>
        {address ? (
          <QRCodeCanvas
            key={address}
            ref={code}
            value={address}
            size={1080}
            marginSize={4}
            level="M"
            title="Your guest link"
          />
        ) : (
          <span>
            Paste your link
            <br />
            to see the code
          </span>
        )}
        <p>{line}</p>
        <img
          width="90"
          alt="AlbumDays"
          src={
            kit +
            "/svg/albumdays-logo-" +
            (ink === "night" ? "dark" : "light") +
            "-theme.svg"
          }
        />
      </div>
    </div>
  );
}
function Space() {
  const [v, set] = useState(["40", "3", "4", "4", "20", "16"]);
  const [guests, pics, mb, clips, sec, rate] = v.map(Number);
  const valid =
    v.every(
      (n, i) =>
        n.trim() &&
        Number(n) >= 0 &&
        Number(n) <= 100000 &&
        (![0, 1, 3].includes(i) || Number.isInteger(+n)),
    ) &&
    guests > 0 &&
    (!pics || mb > 0) &&
    (!clips || (sec > 0 && rate > 0));
  const total = guests * pics * mb + (clips * sec * rate) / 8;
  const change = (i: number, s: string) =>
    set((old) => old.map((n, j) => (i === j ? s : n)));
  return (
    <div className="jTwo">
      <div className="jInputs">
        <h2>Plan an album.</h2>
        <div className="jPair">
          {[
            "Guests",
            "Photos per guest",
            "MB per photo",
            "Clips in total",
            "Seconds per clip",
            "Video Mbps",
          ].map((s, i) => (
            <label key={s}>
              {s}
              <input
                type="number"
                min="0"
                max="100000"
                step={[0, 1, 3].includes(i) ? 1 : "any"}
                value={v[i]}
                onChange={(e) => change(i, e.target.value)}
              />
            </label>
          ))}
        </div>
        <label>
          Use your own photo sizes
          <input
            type="file"
            multiple
            accept="image/*,.heic,.heif"
            onChange={(e) => {
              const list = Array.from(e.target.files || []);
              if (list.length) {
                change(
                  2,
                  String(
                    Math.max(
                      0.001,
                      Math.ceil(
                        list.reduce((a, f) => a + f.size, 0) /
                          list.length /
                          1000,
                      ) / 1000,
                    ),
                  ),
                );
                signal("measure");
              }
            }}
          />
        </label>
      </div>
      <output aria-live="polite">
        {valid ? (
          <>
            <small>Estimated original files</small>
            <strong>{Math.ceil(total).toLocaleString("en-US")} MB</strong>
            <meter
              min="0"
              max="1000"
              value={Math.min(total, 1000)}
              aria-label="Share of a 1 GB album"
            />
            <p>
              {total > 1000
                ? Math.ceil(total - 1000).toLocaleString("en-US") +
                  " MB over a free album. Try fewer files."
                : Math.floor(1000 - total) +
                  " MB left in an empty 1 GB album by this estimate."}
            </p>
            <small>
              {guests * pics} photos · {clips} clips. Excludes audio and
              container overhead. Space is shared and cannot be reserved here.
            </small>
          </>
        ) : (
          <p>
            Enter positive sizes and whole counts up to 100,000. Use zero for
            any unused file type.
          </p>
        )}
      </output>
    </div>
  );
}
function Words() {
  const [occasion, set] = useState("our wedding"),
    [what, subject] = useState("a moment we missed"),
    [style, choose] = useState(0);
  const event = occasion.trim() || "the day",
    moment = what.trim() || "a moment we missed";
  const note = [
    "See " +
      moment +
      "? Scan to share a photo from " +
      event +
      " with the hosts. Only if you’d like to.",
    "We’d love to see " +
      event +
      " through your eyes. If you caught " +
      moment +
      ", you can send us a favorite here. Please check everyone pictured is comfortable sharing. Originals may include location data.",
    "Thank you for being part of " +
      event +
      ". If you have a picture of " +
      moment +
      " to share, our private upload link is still open. No pressure, and thank you for being there.",
  ][style];
  return (
    <div className="jTwo">
      <div className="jInputs">
        <h2>Find the words.</h2>
        <label>
          Where will it go?
          <select value={style} onChange={(e) => choose(+e.target.value)}>
            <option value="0">Table sign</option>
            <option value="1">Group chat</option>
            <option value="2">Thank-you note</option>
          </select>
        </label>
        <label>
          Occasion
          <input
            maxLength={55}
            value={occasion}
            onChange={(e) => set(e.target.value)}
          />
        </label>
        <label>
          Ask for
          <input
            maxLength={65}
            value={what}
            onChange={(e) => subject(e.target.value)}
          />
        </label>
      </div>
      <div className="jQuote">
        <blockquote>{note}</blockquote>
        <CopyText value={note} />
      </div>
    </div>
  );
}
export function GuideTool({ tool }: { tool: string }) {
  const [ready, set] = useState(false);
  useEffect(() => set(true), []);
  return (
    <fieldset
      aria-label="Interactive tools"
      style={{ minWidth: 0 }}
      disabled={!ready}
      aria-busy={!ready}
    >
      <Tool tool={tool} />
    </fieldset>
  );
}
function ClientBundle({ role }: { role: string }) {
  const links = [
    ["Print the table prompts", "event-printables"],
    ["Make a photo sign", "photo-qr-sign"],
    ["Test the printed code", "qr-code-checker"],
    ["Plan room for video", "event-photo-storage"],
    ["Check your originals", "download-event-photos"],
    ["Choose who can view", "private-photo-sharing"],
  ].map(([title, slug]) => ({
    title,
    url: site + "/guides/" + slug + "/?via=" + role,
  }));
  const main =
    links[
      (
        { planner: 0, photographer: 4, venue: 2, creator: 1 } as Record<
          string,
          number
        >
      )[role]
    ];
  const summary =
    "A free event checklist from AlbumDays. " +
    main.title +
    " and keep your private invitation with the host.";
  const note = summary + "\n" + main.url;
  function save() {
    const text = [
      "AlbumDays / Photo handoff",
      "",
      summary,
      "",
      ...links.map((l) => l.title + "\n" + l.url + "\n"),
      "Before the event, try the printed invitation on another phone. Check that the host can see the test picture. After the event, remove signs and verify the backup before closing access.",
      "",
      "Public resources only. No album access or commission is included.",
    ].join("\r\n");
    const a = document.createElement("a");
    a.download = "AlbumDays-" + role + "-handoff.txt";
    a.href = URL.createObjectURL(
      new Blob([text], { type: "text/plain;charset=utf-8" }),
    );
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 20000);
    signal("kit");
  }
  return (
    <div className="jInputs">
      <p>{summary}</p>
      <button onClick={save} className="pill solid">
        <Download /> Save client checklist
      </button>
      <details>
        <summary>For your website or email</summary>
        <p>
          Share a public resource without including an invitation. Disclose any
          business relationship alongside the link.
        </p>
        <CopyText value={note}>Copy introduction</CopyText>
        <CopyText
          value={
            '<a rel="noreferrer" href="' +
            main.url +
            '">' +
            main.title +
            " with AlbumDays</a>"
          }
        >
          Copy website link
        </CopyText>
      </details>
    </div>
  );
}
function Tool({ tool }: { tool: string }) {
  const [role, choose] = useState("planner");
  if (tool === "proof") return <PrintProof />;
  if (tool === "sign") return <Sign />;
  if (tool === "space") return <Space />;
  if (tool === "words") return <Words />;
  return (
    <div className="jTwo">
      <div className="jInputs">
        <h2>{tool === "partner" ? "A client handoff." : "Print the set."}</h2>
        {tool === "partner" ? (
          <>
            <label>
              Your role
              <select value={role} onChange={(e) => choose(e.target.value)}>
                {["planner", "photographer", "venue", "creator"].map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </label>
            <CopyText value={site + "/guides/event-printables/?via=" + role}>
              Copy public kit link
            </CopyText>
            <ClientBundle role={role} />
          </>
        ) : (
          <p>
            Each PDF includes four cut-out prompts, a photo hunt and a handoff
            checklist. Choose your paper and print at actual size.
          </p>
        )}
      </div>
      <div className="jDownloads">
        {["A4", "Letter"].map((s) => (
          <a
            key={s}
            download
            href={base + "/field/AlbumDays-" + s + ".pdf"}
            onClick={() => signal("template")}
          >
            <span>
              {" "}
              {s} <small>PDF · 3 pages</small>
            </span>
            <ArrowDownRight />
          </a>
        ))}
      </div>
    </div>
  );
}
