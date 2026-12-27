import { z } from "zod";
import type { Context } from "hono";
export type Bindings = {
  Bindings: Env;
  Variables: {
    owner: string;
    fresh: boolean;
    signed: number;
    sessionId: string;
    restricted: boolean;
    guest?: Guest;
    recovered?: { user: string; credential: string };
  };
};
export type Ctx = Context<Bindings>;
export type Guest = {
  id: string;
  epoch: string;
  role: "upload" | "view";
  owner: string;
  uploadsPaused: number;
  feed: number;
  cover: string | null;
};
export class Fault extends Error {
  constructor(
    public status: 400 | 401 | 403 | 404 | 409 | 413 | 415 | 429 | 503,
    message: string,
  ) {
    super(message);
  }
}
export function check(
  value: unknown,
  message = "Check the details and try again.",
  status: Fault["status"] = 400,
): asserts value {
  if (!value) throw new Fault(status, message);
}
export const uid = z.string().uuid();
export const label = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .regex(/^[^\u0000-\u001f\u007f]+$/);
export const random = () => crypto.randomUUID();
export const hash = async (data: string | ArrayBuffer) =>
  Buffer.from(
    await crypto.subtle.digest(
      "SHA-256",
      typeof data === "string" ? new TextEncoder().encode(data) : data,
    ),
  ).toString("hex");
export const sql = (
  env: Env,
  query: string,
  ...args: (number | string | null)[]
) => env.DB.prepare(query).bind(...args);
export async function body<T>(c: Ctx, schema: z.ZodType<T>) {
  check(
    c.req.header("Content-Type")?.split(";")[0] === "application/json",
    "Expected JSON.",
    415,
  );
  let value;
  try {
    value = await c.req.json();
  } catch {
    throw new Fault(400, "Invalid JSON.");
  }
  const result = schema.safeParse(value);
  if (!result.success && result.error.issues[0]?.code === "custom")
    throw new Fault(400, result.error.issues[0].message);
  if (!result.success) throw result.error;
  return result.data;
}
export const stale = "The selection changed. Refresh and try again.";
export async function rate(
  c: Ctx,
  group: string,
  count: number,
  seconds = 60,
  scope?: string,
  units = 1,
) {
  const now = Date.now(),
    ends = (Math.floor(now / (seconds * 1000)) + 1) * seconds * 1000;
  check(
    Number.isSafeInteger(units) && units > 0 && units <= count,
    "Request exceeds the current allowance.",
    429,
  );
  const ip = scope || c.req.header("cf-connecting-ip") || "local";
  const key = await hash([c.env.BETTER_AUTH_SECRET, group, ip, ends].join(":"));
  const hit = await sql(
    c.env,
    "INSERT INTO limits(id,requests,ends) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET requests=requests+excluded.requests WHERE requests+excluded.requests<=? RETURNING requests",
    key,
    units,
    ends,
    count,
  ).first();
  if (!hit) {
    c.executionCtx.waitUntil(
      sql(
        c.env,
        "INSERT INTO incidents VALUES(?,?,1) ON CONFLICT(kind,window) DO UPDATE SET total=total+1",
        "limited_" + group,
        Math.floor(now / 3600000) * 3600000,
      ).run(),
    );
  }
  if (!hit) c.header("Retry-After", String(Math.ceil((ends - now) / 1000)));
  check(hit, "Please wait a moment before trying again.", 429);
}
export function changed(r: D1Result) {
  check(r.meta.changes, stale, 409);
}
export const fresh = (c: Ctx) =>
  check(
    c.var.fresh,
    "Sign out and back in before changing account access.",
    403,
  );
