import { AwsClient } from "aws4fetch";
import { check, Fault } from "./common";
type ObjectRef = {
  id: string;
  versionId?: string | null;
  upload?: string | null;
};
const unavailable = "Original storage is busy. Retry shortly.";
export async function b2(
  env: Env,
  file: ObjectRef,
  method: string,
  query: Record<string, string> = {},
  body?: string | ArrayBuffer,
  headers: Record<string, string> = {},
) {
  const { B2_REGION: region, B2_BUCKET: bucket } = env;
  check(
    /^[-a-z0-9]+$/.test(region) && /^[-a-z0-9]+$/.test(bucket),
    "Storage configuration unavailable.",
    503,
  );
  const aws = new AwsClient({
    region,
    service: "s3",
    accessKeyId: env.B2_KEY_ID,
    secretAccessKey: env.B2_APPLICATION_KEY,
    retries: 0,
  });
  const url = new URL(
    "https://s3." +
      region +
      ".backblazeb2.com/" +
      bucket +
      "/originals/" +
      file.id,
  );
  for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
  const req = await aws.sign(url.toString(), {
    method,
    headers,
    body,
    redirect: "manual",
  });
  const response = await fetch(req, {
    redirect: "manual",
    signal: method === "GET" ? undefined : AbortSignal.timeout(120000),
  });
  if (!response.ok && response.status !== 404 && response.status !== 416) {
    console.warn({
      event: "storage_response",
      method,
      status: response.status,
    });
    await response.body?.cancel();
    throw new Fault(503, unavailable);
  }
  return response;
}
export const storageOk = (r: Response) => check(r.ok, unavailable, 503);
export async function head(env: Env, f: ObjectRef) {
  const r = await b2(env, f, "HEAD");
  if (r.status === 404) return;
  storageOk(r);
  const version = r.headers.get("x-amz-version-id");
  check(version && version !== "null", unavailable, 503);
  return { version, size: Number(r.headers.get("Content-Length")) };
}
export async function startParts(env: Env, f: ObjectRef, type: string) {
  const r = await b2(env, f, "POST", { uploads: "" }, undefined, {
    "Content-Type": type,
  });
  storageOk(r);
  const id = (await r.text()).match(/<UploadId>([^<]+)<\/UploadId>/)?.[1];
  check(id, unavailable, 503);
  return id;
}
export async function finishParts(env: Env, f: ObjectRef, parts: string[]) {
  const xml =
    "<CompleteMultipartUpload>" +
    parts
      .map(
        (etag, i) =>
          "<Part><PartNumber>" +
          (i + 1) +
          "</PartNumber><ETag>" +
          etag +
          "</ETag></Part>",
      )
      .join("") +
    "</CompleteMultipartUpload>";
  const r = await b2(env, f, "POST", { uploadId: f.upload! }, xml, {
    "Content-Type": "application/xml",
  });
  storageOk(r);
  check(
    (await r.text()).includes("CompleteMultipartUploadResult"),
    unavailable,
    503,
  );
}
export async function erase(env: Env, f: ObjectRef) {
  if (f.upload) {
    const aborted = await b2(env, f, "DELETE", { uploadId: f.upload });
    if (aborted.status !== 404) storageOk(aborted);
    await aborted.body?.cancel();
  }
  // A bare DELETE on B2 only hides a version. Remove exact versions, including
  // any unacknowledged PUT that succeeded before a network interruption.
  for (let n = 0; n < 3; n++) {
    const latest = await head(env, f);
    if (!latest) return;
    const removed = await b2(env, f, "DELETE", { versionId: latest.version });
    if (removed.status !== 404) storageOk(removed);
    await removed.body?.cancel();
  }
  throw new Fault(503, unavailable);
}
