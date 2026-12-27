// Network boundary for fault injection in isolated workerd tests only.
import { createHash, randomUUID } from "node:crypto";
import { Response } from "miniflare";
export const testStorage = {
  B2_KEY_ID: "test",
  B2_APPLICATION_KEY: "test",
  B2_REGION: "test-region",
  B2_BUCKET: "test-bucket",
};
export function storageLab({ hashOnly = false } = {}) {
  const objects = new Map(),
    partial = new Map(),
    faults = { write: 0, read: 0, delete: 0 },
    stats = { puts: 0, active: 0, peak: 0 };
  async function outboundService(request) {
    const url = new URL(request.url);
    if (
      url.host !== "s3.test-region.backblazeb2.com" ||
      !request.headers.has("authorization")
    )
      return new Response(null, { status: 403 });
    const id = url.pathname.split("/").at(-1),
      q = url.searchParams,
      method = request.method;
    const result = (status = 200, data = null, headers = {}) =>
      new Response(data, { status, headers });
    if (method === "POST" && q.has("uploads")) {
      const upload = randomUUID();
      partial.set(upload, []);
      return result(200, "<UploadId>" + upload + "</UploadId>");
    }
    const parts = partial.get(q.get("uploadId"));
    if (method === "POST" && parts) {
      objects.set(
        id,
        hashOnly
          ? {
              length: parts.reduce((n, p) => n + p.length, 0),
              hashes: parts.map((p) => p.hash),
            }
          : Buffer.concat(parts),
      );
      partial.delete(q.get("uploadId"));
      return result(200, "<CompleteMultipartUploadResult/>");
    }
    if (method === "PUT") {
      stats.active++;
      stats.peak = Math.max(stats.peak, stats.active);
      const body = Buffer.from(await request.arrayBuffer());
      await new Promise((resolve) => setTimeout(resolve, 30));
      stats.active--;
      if (faults.write > 0) {
        faults.write--;
        return result(503);
      }
      const hash = createHash("sha256").update(body).digest("hex");
      if (hash !== request.headers.get("x-amz-content-sha256"))
        return result(400);
      if (parts)
        parts[Number(q.get("partNumber")) - 1] = hashOnly
          ? { length: body.length, hash }
          : body;
      else objects.set(id, body);
      stats.puts++;
      return result(200, null, { etag: hash });
    }
    if (method === "DELETE") {
      if (faults.delete > 0) {
        faults.delete--;
        return result(503);
      }
      if (parts) partial.delete(q.get("uploadId"));
      else if (q.get("versionId") === "version-one") objects.delete(id);
      return result(204);
    }
    if (faults.read > 0) {
      faults.read--;
      return result(503);
    }
    let body = objects.get(id);
    if (!body) return result(404);
    const headers = {
      "x-amz-version-id": "version-one",
      "content-length": String(body.length),
    };
    if (method === "HEAD") return result(200, null, headers);
    if (q.get("versionId") !== "version-one") return result(404);
    const range = request.headers.get("Range");
    if (range) {
      const [, start, end] = /bytes=(\d+)-(\d+)/.exec(range);
      headers["content-range"] =
        "bytes " + start + "-" + end + "/" + body.length;
      body = body.subarray(+start, +end + 1);
      headers["content-length"] = String(body.length);
    }
    return result(range ? 206 : 200, body, headers);
  }
  return { objects, partial, faults, stats, outboundService };
}
