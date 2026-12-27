import { brand } from "./data";

export function Lockup({ primary = false }: { primary?: boolean }) {
  // Align the letter bodies with the mark's optical center. Keep the y's
  // descender below that line, including in print and standalone downloads.
  return (
    <svg
      className="lockup"
      viewBox={primary ? "0 0 664 218" : "0 0 575 125"}
      role="img"
      aria-label={brand}
      focusable="false"
    >
      <g
        transform={
          primary
            ? "translate(-13 0) scale(1.3625)"
            : "translate(-6 0) scale(.78125)"
        }
      >
        <use className="brandSymbol" href="#albumdays-mark" />
      </g>
      <g transform={primary ? "translate(197.4 64.7)" : "translate(113 18.7)"}>
        <use className="brandWord" href="#albumdays-wordmark" />
      </g>
    </svg>
  );
}

export function Opening({ label }: { label: string }) {
  return (
    <main className="opening">
      <div role="status">
        <Lockup />
        <p>{label}</p>
        <noscript>Enable JavaScript to open albums in this browser.</noscript>
      </div>
    </main>
  );
}
