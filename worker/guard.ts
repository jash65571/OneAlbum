import { sql, check, rate, fresh, type Ctx } from "./common";
export type Role = "admin" | "finance" | "support" | "safety";
export const audit = (
  env: Env,
  actor: string | null,
  action: string,
  target: string | null = null,
  reason: string | null = null,
) =>
  sql(
    env,
    "INSERT INTO audit(at,actor,action,target,reason) VALUES(?,?,?,?,?)",
    Date.now(),
    actor,
    action,
    target,
    reason,
  );
export const incident = (env: Env, kind: string) =>
  sql(
    env,
    "INSERT INTO incidents VALUES(?,?,1) ON CONFLICT(kind,window) DO UPDATE SET total=total+1",
    kind,
    Math.floor(Date.now() / 3600000) * 3600000,
  ).run();
export async function operator(c: Ctx, roles: Role[] = []) {
  check(c.env.STAFF_MODE === "enabled", "Staff access is locked.", 403);
  const row = await sql(
    c.env,
    "SELECT role,since FROM staff WHERE owner=? AND NOT EXISTS(SELECT 1 FROM user WHERE id=staff.owner AND restricted=1)",
    c.var.owner,
  ).first<{ role: Role; since: number }>();
  if (!row || (!roles.includes(row.role) && row.role !== "admin")) {
    await rate(c, "admin-denied", 5, 60, c.var.owner);
    await incident(c.env, "admin_denied");
    check(false, "This area is restricted.", 403);
  }
  fresh(c);
  check(
    c.var.signed > row.since && c.var.signed > Date.now() - 600000,
    "Sign out and sign back in with your staff passkey.",
    403,
  );
  return row.role;
}
export async function maintenance(env: Env) {
  const day = 86400000,
    now = Date.now();
  await env.DB.batch([
    sql(
      env,
      "DELETE FROM key_intents WHERE credential IN (SELECT credential FROM key_intents WHERE expires<? LIMIT 250)",
      now,
    ),
    sql(
      env,
      "DELETE FROM tickets WHERE id IN (SELECT id FROM tickets WHERE (status='closed' AND updated<?) OR updated<? LIMIT 50)",
      now - 90 * day,
      now - 365 * day,
    ),
    sql(
      env,
      "DELETE FROM challenge WHERE token IN (SELECT token FROM challenge WHERE expires<? LIMIT 500)",
      now,
    ),
    sql(
      env,
      "DELETE FROM deliveries WHERE id IN (SELECT id FROM deliveries WHERE at<? LIMIT 500)",
      now - 35 * day,
    ),
    sql(env, "DELETE FROM incidents WHERE window<?", now - 30 * day),
    sql(
      env,
      "DELETE FROM audit WHERE seq IN (SELECT seq FROM audit WHERE at<? LIMIT 500)",
      now - 180 * day,
    ),
    sql(
      env,
      "DELETE FROM orders WHERE id IN (SELECT id FROM orders WHERE closed=1 AND checked<? AND NOT EXISTS(SELECT 1 FROM payments WHERE orderId=orders.id) LIMIT 50)",
      now - 90 * day,
    ),
    sql(
      env,
      "DELETE FROM orders WHERE id IN (SELECT id FROM orders WHERE closed=1 AND checked<? LIMIT 50)",
      now - 7 * 365 * day,
    ),
    sql(
      env,
      "UPDATE orders SET active=0,closed=1,status='ended',checked=? WHERE sku='event' AND closed=0 AND until>0 AND until<=?",
      now,
      now,
    ),
  ]);
  const issue = await sql(
    env,
    "SELECT EXISTS(SELECT 1 FROM orders WHERE closed=0 AND failures>=3) OR EXISTS(SELECT 1 FROM tickets WHERE status='open' AND updated<?) OR EXISTS(SELECT 1 FROM incidents WHERE window>=? AND total>=25 AND kind IN ('admin_denied','payment_failed','server_error','bad_webhook')) AS problem",
    now - day,
    now - 3600000,
  ).first<number>("problem");
  if (issue) console.warn({ event: "operations_attention" });
  return issue || 0;
}
