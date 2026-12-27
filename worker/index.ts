import { Hono } from "hono";
import { z } from "zod";
import { accounts, identify } from "./auth";
import { library, guestAccess } from "./library";
import { repair, auditCopies } from "./mirror";
import { collect, transfers } from "./files";
import { check, Fault, rate, type Bindings } from "./common";
const app = new Hono<Bindings>();
app.use("/api/*", async (c, next) => {
  await next();
  c.header("Cache-Control", "private, no-store");
  c.header("Referrer-Policy", "no-referrer");
  c.header("X-Frame-Options", "DENY");
  c.header("X-Content-Type-Options", "nosniff");
});
app.get("/", (c) => c.redirect("/OneAlbum/", 302));
app.use("/api/*", async (c, next) => {
  const url = new URL(c.req.url);
  check(
    c.env.BETTER_AUTH_SECRET?.length >= 32 &&
      (c.env.ORIGIN === url.origin || c.env.PREVIOUS_ORIGIN === url.origin),
    "Site configuration unavailable.",
    503,
  );
  const method = c.req.method;
  const source = c.req.header("Origin"),
    site = c.req.header("Sec-Fetch-Site");
  check(
    (!source || source === url.origin) &&
      (!site || site === "same-origin" || site === "none"),
    "Use the AlbumDays site.",
    403,
  );
  if (!["GET", "HEAD"].includes(method)) {
    check(
      source === url.origin && c.req.header("X-AlbumDays") === "1",
      "Use the AlbumDays site.",
      403,
    );
    const max = method === "PUT" ? 8388608 : 1000000;
    const length = Number(c.req.header("Content-Length"));
    check(
      Number.isSafeInteger(length) &&
        length >= 0 &&
        length <= max &&
        !c.req.header("Content-Encoding"),
      "Check the upload size.",
      413,
    );
  }
  if (!c.req.path.includes("/files/"))
    check(c.req.header("X-AlbumDays") === "1", "Use the AlbumDays site.", 403);
  await next();
});
app.use("/api/me/*", async (c, next) => {
  await identify(c);
  check(c.var.owner, "Sign in to open your albums.", 401);
  if (c.req.method !== "GET") await rate(c, "write", 300, 60, c.var.owner);
  await next();
});
app.use("/api/g/:album/:mode/*", async (c, next) => {
  await guestAccess(c);
  await next();
});
app.route("/api", accounts);
app.route("/api", library);
app.route("/api/me", transfers);
app.route("/api/g/:album/:mode", transfers);
app.notFound((c) => c.json({ error: "Page unavailable." }, 404));
app.onError((e, c) => {
  if (e instanceof Fault) {
    if (e.status === 503 || e.status === 429)
      console.warn({ event: "media_unavailable", status: e.status });
    return c.json({ error: e.message }, e.status);
  }
  if (e instanceof z.ZodError)
    return c.json({ error: "Check the details and try again." }, 400);
  if (/_limit|library_full/.test(e.message))
    return c.json(
      { error: "Storage limit reached. Free space or try later." },
      409,
    );
  if (/UNIQUE|stale|unavailable|constraint/i.test(e.message))
    return c.json(
      { error: "This item changed or already exists. Refresh and try again." },
      409,
    );
  console.error({
    event: "request_failed",
    class: e.name,
    db: e.message.includes("D1_ERROR"),
  });
  return c.json(
    { error: "We couldn’t finish that. Please retry shortly." },
    503,
  );
});
export default {
  fetch: app.fetch,
  scheduled: async (_event: ScheduledController, env: Env) => {
    await collect(env);
    await repair(env);
    await auditCopies(env);
  },
} satisfies ExportedHandler<Env>;
