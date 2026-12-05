import { STAT_KEYS, type PostStats } from "@/lib/types";

const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
/** 1200 becomes 1.2K. */
export const short = (n: number) => compact.format(n);
export const percent = (r: number) => `${(r * 100).toFixed(r < 0.1 ? 1 : 0)}%`;
export const hasNumbers = (s: PostStats | null | undefined): s is PostStats => !!s && STAT_KEYS.some((k) => typeof s[k] === "number");

export function ago(iso: string) {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (mins < 2) return "just now";
  if (mins < 60) return `${mins} minutes ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} ${hours === 1 ? "hour" : "hours"} ago`;
  const days = Math.round(hours / 24);
  return `${days} ${days === 1 ? "day" : "days"} ago`;
}
