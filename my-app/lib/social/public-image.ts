import "server-only";
import { timingSafeEqual } from "node:crypto";
import { sign } from "@/lib/mail/vault";

/**
 * Instagram downloads pictures from a public address instead of taking an upload. Each address names one slide of one
 * post, ends at a set time, and is signed, so nobody can guess another post's picture or keep using an old link.
 */
const LIFETIME = 60 * 60; // seconds; Instagram fetches within moments of being asked

const base = () => (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/$/, "");
const payload = (postId: string, slide: number, ends: number) => `creative:${postId}:${slide}:${ends}`;

export function publicImageUrl(postId: string, slide: number) {
  const ends = Math.floor(Date.now() / 1000) + LIFETIME;
  return `${base()}/api/public/creative/${postId}/${slide}.jpg?ends=${ends}&sig=${sign(payload(postId, slide, ends))}`;
}

export function checkPublicImage(postId: string, slide: number, ends: number, sig: string) {
  if (!Number.isInteger(ends) || ends < Date.now() / 1000) return false;
  const expected = sign(payload(postId, slide, ends));
  return sig.length === expected.length && timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
}

/** Instagram cannot reach a computer's own address, so posting there only works from the live site. */
export const publicImagesReachable = () => !/localhost|127\.0\.0\.1/.test(base());
