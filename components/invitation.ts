import { stops, type Finish } from "./colors";
import { invite } from "./data";
import type { Album } from "./model";

// Only bundled print numbers and colors can travel with an invitation.
// Never include a private media ID, file, arbitrary image URL or profile name.
export function guestHref(album: Album, view: boolean, host: string) {
  const link = invite(album.id, view ? "view" : "upload");
  if (album.sample) return link;
  const ink = stops(album.cloth).filter(Boolean).join("").replaceAll("#", "");
  const book = ink + (album.print ?? 0);
  const signed = host.trim();
  return (
    link +
    "&book=" +
    book +
    "#" +
    encodeURIComponent(album.name) +
    (signed ? "&host=" + encodeURIComponent(signed) : "")
  );
}
export function readInvite(hash: string, book: string | null) {
  const [label, signature] = hash.slice(1).split("&host=");
  let name = "",
    host = "";
  try {
    name = decodeURIComponent(label).slice(0, 80);
    host = decodeURIComponent(signature || "").slice(0, 36);
  } catch {}
  const match = book?.match(/^([a-f0-9]{6})([a-f0-9]{6})?([0-3])$/i);
  const cloth: Finish = match
    ? match[2]
      ? ["#" + match[1], "#" + match[2]]
      : "#" + match[1]
    : 0;
  return { name, host, cloth, print: Number(match?.[3] || 0) };
}
