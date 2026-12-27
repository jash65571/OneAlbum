const http = require("node:http"),
  fs = require("node:fs"),
  path = require("node:path");
const root = path.resolve("out");
http
  .createServer((req, res) => {
    const url = new URL(req.url, "http://localhost").pathname.replace(/%5B/gi,"[").replace(/%5D/gi,"]");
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
        ".vtt":"text/vtt",
        ".jpg":"image/jpeg",
        ".pdf":"application/pdf",
      }[path.extname(file)] || "application/octet-stream",
    );
    fs.createReadStream(file).pipe(res);
  })
  .listen(4218, "127.0.0.1");
