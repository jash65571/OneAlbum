const http = require("node:http"),
  fs = require("node:fs"),
  path = require("node:path");
const root = path.resolve("out");
function serve(req, res) {
  const url = new URL(req.url, "http://localhost").pathname
    .replace(/%5B/gi, "[")
    .replace(/%5D/gi, "]");
  const file = path.resolve(
    root,
    "." +
      url.replace(/^\/OneAlbum/, "") +
      (url.endsWith("/") ? "index.html" : ""),
  );
  if (
    !file.startsWith(root + path.sep) ||
    !fs.existsSync(file) ||
    !fs.statSync(file).isFile()
  ) {
    res.writeHead(404);
    return res.end("Missing");
  }
  res.setHeader(
    "Content-Type",
    {
      ".html": "text/html; charset=utf-8",
      ".js": "text/javascript",
      ".txt": "text/plain",
      ".css": "text/css",
      ".woff2": "font/woff2",
      ".svg": "image/svg+xml",
      ".png": "image/png",
      ".ico": "image/x-icon",
      ".zip": "application/zip",
      ".webmanifest": "application/manifest+json",
      ".webp": "image/webp",
      ".mp4": "video/mp4",
      ".vtt": "text/vtt",
      ".jpg": "image/jpeg",
      ".pdf": "application/pdf",
    }[path.extname(file)] || "application/octet-stream",
  );
  const size = fs.statSync(file).size;
  let start = 0;
  let end = size - 1;
  res.setHeader("Accept-Ranges", "bytes");
  if (req.headers.range && req.method === "GET") {
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
    if (range && (range[1] || range[2])) {
      start = range[1]
        ? Number(range[1])
        : Math.max(0, size - Number(range[2]));
      if (range[1] && range[2]) end = Math.min(end, Number(range[2]));
    } else start = size;
    if (start > end || !Number.isSafeInteger(start)) {
      res.writeHead(416, { "Content-Range": "bytes */" + size });
      return res.end();
    }
    res.statusCode = 206;
    res.setHeader("Content-Range", "bytes " + start + "-" + end + "/" + size);
  }
  res.setHeader("Content-Length", end - start + 1);
  if (req.method === "HEAD" || !size) return res.end();
  const stream = fs.createReadStream(file, { start, end });
  stream.on("error", () => res.destroy());
  res.on("close", () => stream.destroy());
  stream.pipe(res);
}
module.exports = serve;
if (require.main === module) http.createServer(serve).listen(4218, "127.0.0.1");
