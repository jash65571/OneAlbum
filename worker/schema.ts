import { sqliteTable, text, integer } from "drizzle-orm/sqlite-core";
const id = () => text().primaryKey();
const time = () => integer({ mode: "timestamp_ms" }).notNull();
const timestamps = () => ({ createdAt: time(), updatedAt: time() });
const ref = () =>
  text()
    .notNull()
    .references(() => user.id, { onDelete: "cascade" });
export const user = sqliteTable("user", {
  id: id(),
  name: text().notNull(),
  email: text().notNull().unique(),
  emailVerified: integer({ mode: "boolean" }).notNull(),
  image: text(),
  ...timestamps(),
  revision: integer().notNull().default(0),
  theme: text(),
  grid: text(),
  sampleLikes: text().notNull().default("[]"),
  reserved: integer().notNull().default(0),
  recovery: text(),
  restricted: integer({ mode: "boolean" }).notNull().default(false),
  fileCount: integer().notNull().default(0),
});
export const session = sqliteTable("session", {
  id: id(),
  expiresAt: time(),
  token: text().unique().notNull(),
  ...timestamps(),
  ipAddress: text(),
  userAgent: text(),
  userId: ref(),
});
export const account = sqliteTable("account", {
  id: id(),
  accountId: text().notNull(),
  providerId: text().notNull(),
  userId: ref(),
  accessToken: text(),
  refreshToken: text(),
  idToken: text(),
  accessTokenExpiresAt: integer({ mode: "timestamp_ms" }),
  refreshTokenExpiresAt: integer({ mode: "timestamp_ms" }),
  scope: text(),
  password: text(),
  ...timestamps(),
});
export const verification = sqliteTable("verification", {
  id: id(),
  identifier: text().notNull().unique(),
  value: text().notNull(),
  expiresAt: time(),
  ...timestamps(),
});
export const passkey = sqliteTable("passkey", {
  id: id(),
  name: text(),
  publicKey: text().notNull(),
  userId: ref(),
  credentialID: text().notNull().unique(),
  counter: integer().notNull(),
  deviceType: text().notNull(),
  backedUp: integer({ mode: "boolean" }).notNull(),
  transports: text(),
  createdAt: time(),
  aaguid: text(),
});
export const circles = sqliteTable("circles", {
  id: id(),
  name: text().notNull(),
  owner: text().notNull(),
  color: text({ mode: "json" }),
  version: integer().notNull().default(1),
});
export const albums = sqliteTable("albums", {
  id: id(),
  owner: text().notNull(),
  name: text().notNull(),
  date: text().notNull(),
  type: text().notNull(),
  circle: text(),
  cover: text(),
  cloth: text({ mode: "json" }),
  print: integer(),
  place: text(),
  shape: text(),
  host: text().notNull().default(""),
  restricted: integer({ mode: "boolean" }).notNull().default(false),
  review: integer({ mode: "boolean" }).notNull().default(false),
  uploadsPaused: integer({ mode: "boolean" }).notNull().default(false),
  trashedAt: integer(),
  version: integer().notNull().default(1),
  epoch: text().notNull(),
  reserved: integer().notNull().default(0),
  sampleRef: text(),
  legacy: text(),
  imported: integer().notNull().default(0),
});
