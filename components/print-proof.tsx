"use client";
import { useState, useRef, useEffect } from "react";
import { signal } from "./signal";
import { ScanLine, ImagePlus, FileCheck, ScanQrCode } from "lucide-react";

// Treat both the image and the decoded text as private, untrusted data.
// No code is followed, linked, logged or even printed to the page.
export function PrintProof() {
  const [expected, set] = useState(""),
    [message, show] = useState(""),
    [busy, wait] = useState(false),
    [selected, pick] = useState(false);
  const file = useRef<HTMLInputElement>(null),
    sequence = useRef(0);
  useEffect(
    () => () => {
      sequence.current++;
    },
    [],
  );
  function clear() {
    sequence.current++;
    wait(false);
    show("");
  }
  async function check() {
    const blob = file.current?.files?.[0];
    if (!blob) {
      show("Choose one image first.");
      return;
    }
    if (
      !["image/png", "image/webp", "image/jpeg"].includes(blob.type) ||
      blob.size > 16 * 1024 * 1024
    ) {
      show("Use a JPEG, PNG or WebP image up to 16 MB.");
      return;
    }
    const want = expected.trim();
    if (want && !https(want)) {
      show("Paste a complete HTTPS link or leave that field blank.");
      return;
    }
    const id = ++sequence.current;
    wait(true);
    show("Checking on this device…");
    const src = URL.createObjectURL(blob);
    try {
      const img = new Image();
      img.src = src;
      const [{ default: decode }] = await Promise.all([
        import("jsqr"),
        img.decode(),
      ]);
      if (sequence.current !== id) return;
      if (img.naturalWidth * img.naturalHeight > 48000000) throw Error();
      const canvas = document.createElement("canvas");
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) throw Error();
      let found = null;
      for (const max of [960, 1600]) {
        const scale = Math.min(
          1,
          max / Math.max(img.naturalWidth, img.naturalHeight),
        );
        canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
        context.drawImage(img, 0, 0, canvas.width, canvas.height);
        const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
        found = decode(pixels.data, canvas.width, canvas.height, {
          inversionAttempts: "attemptBoth",
        });
        if (found || scale === 1) break;
      }
      canvas.width = 0;
      if (!found) {
        show(
          "No code found. Crop around one code, keep the border and try again in even light.",
        );
        return;
      }
      const value = found.data;
      if (!https(value)) {
        show("Code found. This is not a plain HTTPS link. Nothing was opened.");
        return;
      }
      show(
        !want
          ? "Readable HTTPS code. Paste the expected link and check again to compare."
          : value === want
            ? "Exact match. Test the printed sign on a second phone before making copies."
            : "Different link. Check the invitation and replace the sign before printing.",
      );
      signal("proof");
    } catch {
      if (sequence.current === id)
        show(
          "Cannot read this file. Try a smaller screenshot and check your connection.",
        );
    } finally {
      URL.revokeObjectURL(src);
      if (sequence.current === id) wait(false);
    }
  }
  return (
    <div className="jTwo jProof">
      <div className="jInputs">
        <h2>Check the print.</h2>
        <label className="jPicker">
          <span>
            {selected ? <FileCheck /> : <ImagePlus />}
            {selected ? "Replace selected photo" : "Photo or screenshot"}
          </span>
          <small>JPEG, PNG or WebP · Up to 16 MB</small>
          <input
            aria-label="Photo or screenshot"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            ref={file}
            onChange={() => {
              clear();
              pick(!!file.current?.files?.length);
            }}
          />
        </label>
        <label>
          Expected link (optional)
          <input
            type="url"
            placeholder="https://"
            value={expected}
            maxLength={4096}
            onChange={(e) => {
              clear();
              set(e.target.value);
            }}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
          />
        </label>
        <div className="jActions">
          <button
            disabled={busy}
            type="button"
            className="pill solid"
            onClick={check}
          >
            <ScanLine />
            Check code
          </button>
          <button
            type="button"
            className="pill outline"
            onClick={() => {
              clear();
              set("");
              pick(false);
              if (file.current) file.current.value = "";
            }}
          >
            Clear
          </button>
        </div>
      </div>
      <div className="jQuote jFinding">
        <ScanQrCode size={52} strokeWidth={1.2} aria-hidden="true" />
        <p role="status">
          {message ||
            "Choose a photo with just one code. No image or address leaves this page."}
        </p>
        <small>
          Checks readability and exact text only. It cannot check permissions,
          safety or expiry.
        </small>
      </div>
    </div>
  );
}
function https(value: string) {
  try {
    if (
      !/^https:\/\/[^/]/i.test(value) ||
      /[\s\\\u0000-\u001f\u007f]/u.test(value)
    )
      return false;
    const url = new URL(value);
    return !!url.hostname && !url.username && !url.password;
  } catch {
    return false;
  }
}
