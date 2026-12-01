import "server-only";
import { randomBytes, randomUUID } from "node:crypto";
import type { Mailbox } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { compose } from "@/lib/mail/compose";
import { draftAnswers, readReplies } from "@/lib/mail/inbox";
import { leave } from "@/lib/mail/people";
import { capToday, type Step } from "@/lib/mail/providers";
import { deliver, NotSent } from "@/lib/mail/send";
import { replyDomain } from "@/lib/mail/service";
import { newToken } from "@/lib/mail/vault";
import { dayKey, zoned } from "@/lib/time";

const MINUTE = 60_000;
const DAY = 86_400_000;

/** Are we inside this mailbox's sending hours, in its own time zone? */
export function inWindow(box: Pick<Mailbox, "startHour" | "endHour" | "weekdaysOnly" | "timeZone">, now = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: box.timeZone, weekday: "short", hour: "2-digit", hourCycle: "h23" }).formatToParts(now).map((p) => [p.type, p.value]));
  const hour = Number(parts.hour);
  return hour >= box.startHour && hour < box.endHour && !(box.weekdaysOnly && /Sat|Sun/.test(parts.weekday));
}

export const sentToday = (box: Pick<Mailbox, "id" | "timeZone">, now = new Date()) =>
  prisma.mailMessage.count({ where: { mailboxId: box.id, createdAt: { gte: zoned(dayKey(now, box.timeZone), "00:00", box.timeZone) } } });

/** Automations pick up people as things happen to them. */
async function enrolFromTriggers() {
  const campaigns = await prisma.mailCampaign.findMany({ where: { status: "RUNNING", trigger: { not: "LIST" }, startedAt: { not: null } } });
  for (const c of campaigns) {
    const since = c.startedAt!;
    const leads = await prisma.lead.findMany({
      where: {
        workspaceId: c.workspaceId, email: { not: null },
        ...(c.trigger === "NEW_LEAD" ? { createdAt: { gte: since }, stage: "NEW" as const, source: { not: "Email reply" } }
          : c.trigger === "WON" ? { updatedAt: { gte: since }, stage: "WON" as const }
          : { updatedAt: { gte: new Date(since.getTime() - 30 * DAY), lte: new Date(Date.now() - 14 * DAY) }, stage: { in: ["CONTACTED" as const, "QUALIFIED" as const] } }),
      },
      orderBy: { updatedAt: "desc" }, take: 100,
    });
    for (const lead of leads) {
      const email = lead.email!.toLowerCase();
      await prisma.contact.createMany({ data: [{ workspaceId: c.workspaceId, email, name: lead.name, data: lead.company ? { company: lead.company } : {}, token: newToken() }], skipDuplicates: true });
      const contact = await prisma.contact.findUnique({ where: { workspaceId_email: { workspaceId: c.workspaceId, email } }, select: { id: true, status: true } });
      if (contact?.status === "ACTIVE") await prisma.enrollment.createMany({ data: [{ campaignId: c.id, contactId: contact.id }], skipDuplicates: true });
    }
  }
}

async function advance(enrollment: { id: string; step: number }, steps: Step[]) {
  const next = enrollment.step + 1;
  await prisma.enrollment.updateMany({
    where: { id: enrollment.id, step: enrollment.step },
    data: next >= steps.length ? { step: next, status: "DONE" } : { step: next, nextAt: new Date(Date.now() + Math.max(1, steps[next].waitDays) * DAY) },
  });
}

const pause = (id: string, status: "paused" | "error", statusNote: string) => prisma.mailbox.update({ where: { id }, data: { status, statusNote } });

/** Sends at most one message, so a mailbox never bursts. */
async function sendOne(box: Mailbox) {
  const now = new Date();
  if (!inWindow(box, now) || box.nextSendAt > now) return;
  if ((await sentToday(box, now)) >= capToday(box, now)) return;

  const recent = await prisma.mailMessage.findMany({ where: { mailboxId: box.id, status: { in: ["SENT", "BOUNCED"] } }, orderBy: { createdAt: "desc" }, take: 60, select: { status: true } });
  const bounced = recent.filter((r) => r.status === "BOUNCED").length;
  if (recent.length >= 20 && bounced / recent.length > 0.05) {
    await pause(box.id, "paused", `${bounced} of the last ${recent.length} messages bounced. Clean the list before carrying on, or this address will start landing in spam.`);
    return;
  }

  for (let tries = 0; tries < 10; tries++) {
    const due = await prisma.enrollment.findFirst({
      where: { status: "ACTIVE", nextAt: { lte: now }, campaign: { mailboxId: box.id, status: "RUNNING" } },
      orderBy: [{ step: "desc" }, { nextAt: "asc" }], // Follow-ups before new people.
      include: { campaign: true, contact: true },
    });
    if (!due) return;
    const steps = due.campaign.steps as unknown as Step[];
    const step = steps[due.step];
    if (!step || due.contact.status !== "ACTIVE") {
      await prisma.enrollment.update({ where: { id: due.id }, data: { status: step ? "STOPPED" : "DONE" } });
      continue;
    }
    const mail = compose(step, due.contact, box);
    if (mail.missing.length) {
      await prisma.enrollment.update({ where: { id: due.id }, data: { status: "STOPPED" } });
      continue;
    }
    const messageId = `<${randomUUID()}@${box.email.split("@")[1]}>`;
    // The unique row comes first. If anything dies after this line the person gets nothing, rather than the same mail twice.
    const claimed = await prisma.mailMessage.createMany({ data: [{ workspaceId: box.workspaceId, mailboxId: box.id, contactId: due.contactId, campaignId: due.campaignId, enrollmentId: due.id, step: due.step, messageId, subject: mail.subject, status: "SENDING" }], skipDuplicates: true });
    if (!claimed.count) {
      await advance(due, steps);
      continue;
    }
    const first = due.step > 0 ? await prisma.mailMessage.findFirst({ where: { enrollmentId: due.id, status: "SENT" }, orderBy: { step: "asc" } }) : null;
    const replies = replyDomain();
    const replyCode = !box.readsReplies && replies ? randomBytes(10).toString("hex") : null;
    if (replyCode) await prisma.mailMessage.update({ where: { messageId }, data: { replyCode } });
    const set = (data: { statusNote?: string | null; nextSendAt?: Date }) => prisma.mailbox.update({ where: { id: box.id }, data });
    try {
      const sent = await deliver(box, {
        to: { address: due.contact.email, name: due.contact.name }, subject: mail.subject, text: mail.text, html: mail.html, headers: mail.headers, messageId,
        replyTo: replyCode ? `reply-${replyCode}@${replies}` : undefined, after: first,
      });
      await prisma.mailMessage.update({ where: { messageId }, data: { status: "SENT", ...sent } });
      await advance(due, steps);
      await set({ nextSendAt: new Date(Date.now() + MINUTE), statusNote: null });
    } catch (error) {
      const e = error instanceof NotSent ? error : new NotSent("other", String(error).slice(0, 300), false);
      const retry = e.safe && ["signin", "busy", "limit", "reputation"].includes(e.kind);
      // Nothing left our hands, so this step may be tried again. Otherwise the row stays and blocks a second copy.
      if (retry) await prisma.mailMessage.delete({ where: { messageId } });
      else await prisma.mailMessage.update({ where: { messageId }, data: { status: e.kind === "address" ? "BOUNCED" : "FAILED", error: e.message } });
      if (e.kind === "signin") await pause(box.id, "error", e.message);
      else if (e.kind === "reputation") await pause(box.id, "paused", `A server refused the message as unwanted: ${e.message.slice(0, 160)}`);
      else if (e.kind === "limit") await set({ statusNote: "Your mail company says the limit is reached. Waiting three hours.", nextSendAt: new Date(Date.now() + 180 * MINUTE) });
      else if (e.kind === "busy") await set({ statusNote: `${e.message} Trying again shortly.`, nextSendAt: new Date(Date.now() + 5 * MINUTE) });
      else if (e.kind === "address") {
        await leave(due.contactId, "BOUNCED", "Address refused");
        await set({ nextSendAt: new Date(Date.now() + MINUTE) });
      } else {
        await prisma.enrollment.update({ where: { id: due.id }, data: { status: "STOPPED" } });
        await set({ nextSendAt: new Date(Date.now() + 2 * MINUTE) });
      }
    }
    return;
  }
}

async function weeklyReports() {
  const due = await prisma.workspace.findMany({ where: { weeklyReport: true, OR: [{ weeklyReportAt: null }, { weeklyReportAt: { lt: new Date(Date.now() - 6 * DAY) } }], mailboxes: { some: { status: "ok" } } }, include: { mailboxes: { where: { status: "ok" }, orderBy: { createdAt: "asc" }, take: 1 } }, take: 20 });
  for (const w of due) {
    const box = w.mailboxes[0];
    const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: box.timeZone, weekday: "short", hour: "2-digit", hourCycle: "h23" }).formatToParts(new Date()).map((p) => [p.type, p.value]));
    if (parts.weekday !== "Mon" || Number(parts.hour) < 8 || Number(parts.hour) > 11) continue;
    const claimed = await prisma.workspace.updateMany({ where: { id: w.id, weeklyReportAt: w.weeklyReportAt }, data: { weeklyReportAt: new Date() } });
    if (!claimed.count) continue;
    const since = new Date(Date.now() - 7 * DAY);
    const mine = { workspaceId: w.id };
    const [posts, clicks, leads, won, sent, replies, waiting, next] = await Promise.all([
      prisma.post.count({ where: { ...mine, status: "PUBLISHED", publishedAt: { gte: since } } }),
      prisma.linkClick.count({ where: { link: mine, createdAt: { gte: since } } }),
      prisma.lead.count({ where: { ...mine, createdAt: { gte: since } } }),
      prisma.lead.count({ where: { ...mine, stage: "WON", updatedAt: { gte: since } } }),
      prisma.mailMessage.count({ where: { ...mine, status: "SENT", createdAt: { gte: since } } }),
      prisma.mailReply.count({ where: { ...mine, receivedAt: { gte: since } } }),
      prisma.lead.findMany({ where: { ...mine, stage: "NEW" }, take: 5, orderBy: { createdAt: "asc" } }),
      prisma.task.findMany({ where: { ...mine, doneAt: null }, take: 3, orderBy: [{ week: "asc" }, { createdAt: "asc" }] }),
    ]);
    const n = (c: number, one: string, many = `${one}s`) => `${c} ${c === 1 ? one : many}`;
    const text = [`Last week: ${n(posts, "post")} out, ${n(clicks, "link click")}, ${n(leads, "new lead")}, ${won} won.`, `Email: ${n(sent, "message")} sent, ${n(replies, "reply", "replies")}.`, waiting.length ? `\nStill waiting for a reply from you:\n${waiting.map((l) => `- ${l.name}${l.company ? `, ${l.company}` : ""}`).join("\n")}` : "", next.length ? `\nNext jobs:\n${next.map((t) => `- ${t.title}`).join("\n")}` : ""].filter(Boolean).join("\n");
    try {
      await deliver(box, { to: { address: box.email }, subject: `Your week: ${n(leads, "new lead")}`, text, messageId: `<${randomUUID()}@${box.email.split("@")[1]}>` });
    } catch (error) {
      console.error("Weekly report not sent:", error instanceof Error ? error.message : error);
    }
  }
}

/** One turn of the engine. Safe to run from several places at once, because each mailbox is leased. */
export async function tick() {
  await enrolFromTriggers().catch((e) => console.error("Automations:", e instanceof Error ? e.message : e));
  const now = new Date();
  const boxes = await prisma.mailbox.findMany({ where: { leaseUntil: { lte: now }, status: { in: ["ok", "paused"] } }, orderBy: { leaseUntil: "asc" }, take: 25 });
  let touched = 0;
  const work = async (box: Mailbox) => {
    const mine = await prisma.mailbox.updateMany({ where: { id: box.id, leaseUntil: box.leaseUntil }, data: { leaseUntil: new Date(Date.now() + 3 * MINUTE) } });
    if (!mine.count) return;
    touched++;
    try {
      // Replies first, so nobody who has just answered or left gets the next message.
      if (!box.lastSyncAt || now.getTime() - box.lastSyncAt.getTime() > 4 * MINUTE) await readReplies(box).catch(async (e) => {
        console.error("Inbox:", e instanceof Error ? e.message : e);
        await prisma.mailbox.update({ where: { id: box.id }, data: { lastSyncAt: new Date() } });
      });
      if (box.status === "ok") await sendOne(box);
    } catch (error) {
      console.error("Mailbox:", error instanceof Error ? error.message : error);
    } finally {
      await prisma.mailbox.updateMany({ where: { id: box.id }, data: { leaseUntil: new Date() } });
    }
  };
  for (let i = 0; i < boxes.length; i += 5) await Promise.all(boxes.slice(i, i + 5).map(work));
  await prisma.mailCampaign.updateMany({ where: { status: "RUNNING", trigger: "LIST", enrollments: { some: {}, none: { status: "ACTIVE" } } }, data: { status: "DONE" } });
  await draftAnswers().catch((e) => console.error("Drafts:", e instanceof Error ? e.message : e));
  await weeklyReports().catch((e) => console.error("Weekly report:", e instanceof Error ? e.message : e));
  return touched;
}
