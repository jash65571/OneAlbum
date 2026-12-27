import { createHash } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
// Static Next hydration scripts vary by page. Pin the exact inline text in
// the HTML so the policy also applies to Pages, without executing a Worker.
for (const path of readdirSync("out", { recursive: true })) {
  if (!path.endsWith(".html")) continue;
  const file = join("out", path),
    html = readFileSync(file, "utf8");
  const hashes = new Set();
  for (const [, attrs, body] of html.matchAll(
    /<script\b([^>]*)>([\s\S]*?)<\/script>/gi,
  )) {
    if (!/\bsrc=/.test(attrs) && body)
      hashes.add(
        "'sha256-" +
          createHash("sha256")
            .update(body.replaceAll("\r\n", "\n"))
            .digest("base64") +
          "'",
      );
  }
  if (!hashes.size || !html.includes("<head>"))
    throw Error("Missing inline policy input " + path);
  const value =
    "script-src 'self' 'wasm-unsafe-eval' " +
    Array.from(hashes).join(" ") +
    "; object-src 'none'; base-uri 'none'; form-action 'self'";
  writeFileSync(
    file,
    html.replace(
      "<head>",
      '<head><meta http-equiv="Content-Security-Policy" content="' +
        value +
        '"/>',
    ),
  );
}
