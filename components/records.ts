// The Worker and the browser validate the same records before a restore can write anything.
import { z } from "zod";
export const uid = z.string().uuid();
export const label = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .regex(/^[^\u0000-\u001f\u007f]+$/);
const hex = z.string().regex(/^#[0-9a-f]{6}$/i),
  finish = z.union([hex, z.tuple([hex, hex]), z.int().min(0).max(6)]);
export const shape = z.enum([
  "Classic",
  "Heart",
  "Travel",
  "Camera",
  "Birthday",
  "Ticket",
  "Cat",
  "Bloom",
]);
export const albumInput = z.object({
  id: uid,
  name: label(80),
  type: label(40),
  date: z.iso.date(),
  place: z.string().max(80).optional(),
  circle: z.union([uid, z.literal("")]).optional(),
  cover: uid.optional(),
  cloth: finish.optional(),
  print: z.int().min(0).max(3).optional(),
  version: z.int().positive().optional(),
});
export const circleInput = z.object({
  id: uid,
  name: label(80),
  color: finish.optional(),
  version: z.int().positive().optional(),
});
export const profile = z.object({
  name: z.string().trim().max(60).optional(),
  theme: z.enum(["dark", "light"]).optional(),
  grid: z.enum(["large", "tight"]).optional(),
});

export const importAlbum = albumInput.extend({
  shape: shape.optional(),
  uploadsPaused: z.boolean().optional(),
  review: z.boolean().optional(),
  host: z.string().trim().max(36).optional(),
});
export const sampleLikes = z
  .array(
    z
      .string()
      .regex(
        /^(?:como|vows|coast|lisbon)\d{1,2}$|^(?:fireworks|confetti|lake)$/,
      ),
  )
  .max(100);
export const mime = z.enum([
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
  "image/avif",
  "image/heic",
  "image/heif",
  "image/x-raw",
  "image/bmp",
  "video/x-matroska",
  "video/quicktime",
  "video/mp4",
  "video/webm",
]);

export const importMedia = z.object({
  id: uid,
  date: z.int().positive(),
  by: label(80),
  source: z.enum(["library", "guest"]),
  favorite: z.boolean(),
  held: z.boolean().optional(),
  note: z
    .string()
    .max(400)
    .regex(/^[^\u0000-\u001f\u007f]*$/)
    .optional(),
  trashedAt: z.int().positive().optional(),
});
