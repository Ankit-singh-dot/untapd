/**
 * Runs the mail engine every minute when the app is hosted on a server that stays on.
 * On serverless hosting leave MAIL_WORKER unset and call /api/cron/mail from a scheduler instead.
 */
export function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.MAIL_WORKER !== "on" || !process.env.CRON_SECRET) return;
  const holder = globalThis as unknown as { mailTimer?: ReturnType<typeof setInterval> };
  if (holder.mailTimer) return;
  const url = `http://127.0.0.1:${process.env.PORT ?? 3000}/api/cron/mail`;
  holder.mailTimer = setInterval(() => {
    fetch(url, { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` }, signal: AbortSignal.timeout(120_000) }).catch(() => {});
  }, 60_000);
}
