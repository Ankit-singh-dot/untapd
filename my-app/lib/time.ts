import "server-only";
import { cookies } from "next/headers";

/** The viewer's time zone, set by the browser in a cookie. */
export async function getTimeZone() {
  const tz = (await cookies()).get("tz")?.value;
  if (tz) {
    try {
      new Intl.DateTimeFormat("en", { timeZone: decodeURIComponent(tz) });
      return decodeURIComponent(tz);
    } catch {}
  }
  return "Asia/Kolkata";
}

const part = (date: Date, tz: string) =>
  Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(date).map((p) => [p.type, p.value]),
  );

/** "2026-12-01" in the given zone. */
export function dayKey(date: Date, tz: string) {
  const p = part(date, tz);
  return `${p.year}-${p.month}-${p.day}`;
}
export function timeKey(date: Date, tz: string) {
  const p = part(date, tz);
  return `${p.hour}:${p.minute}`;
}

export function zoned(day: string, time: string, tz: string) {
  const guess = new Date(`${day}T${time}:00Z`);
  if (Number.isNaN(guess.getTime())) throw new Error("That date is not valid");
  let result = guess;
  // Two passes settle the offset when the guess lands on the other side of a clock change.
  for (let i = 0; i < 2; i++) {
    const p = part(result, tz);
    const shown = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute);
    result = new Date(result.getTime() + (guess.getTime() - shown));
  }
  return result;
}

export function addDays(day: string, n: number) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export const showDay = (date: Date, tz: string) => new Intl.DateTimeFormat("en-GB", { timeZone: tz, weekday: "short", day: "numeric", month: "short" }).format(date);
export const showTime = (date: Date, tz: string) => new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" }).format(date);

export const POST_TIME: Record<string, string> = { LINKEDIN: "09:00", INSTAGRAM: "18:30", TWITTER: "10:00", FACEBOOK: "13:00", EMAIL: "10:00", BLOG: "08:30", YOUTUBE: "16:00" };
