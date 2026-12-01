import "server-only";
import { simpleParser } from "mailparser";
import type { Mailbox } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { imapFor } from "@/lib/mail/connect";
import { accessFor } from "@/lib/mail/oauth";
import { leave } from "@/lib/mail/people";
import { draftReply } from "@/lib/strategist";
import type { Answers, Brief, ScanSummary } from "@/lib/types";

export interface Incoming { messageId: string; from: string; subject: string; refs: string[]; auto: boolean; bounce: boolean; text: string; source: string; date: Date }

const ids = (value: unknown) => String(Array.isArray(value) ? value.join(" ") : value ?? "").match(/<[^<>\s]+>/g) ?? [];

export async function parseIncoming(source: Buffer): Promise<Incoming> {
  const mail = await simpleParser(source, { skipHtmlToText: false, skipImageLinks: true });
  const from = mail.from?.value[0]?.address?.toLowerCase() ?? "";
  const header = (k: string) => String(mail.headers.get(k) ?? "");
  const raw = source.toString("utf8");
  const bounce = /^(mailer-daemon|postmaster|mail-daemon)@/i.test(from) || /report-type="?delivery-status/i.test(raw.slice(0, 6000));
  return {
    messageId: mail.messageId ?? `<none-${mail.date?.getTime() ?? 0}-${from}>`,
    from, subject: mail.subject ?? "", refs: [...ids(mail.inReplyTo), ...ids(mail.references)],
    auto: /auto-(replied|generated)/i.test(header("auto-submitted")) || /auto_reply|bulk|junk/i.test(header("precedence")) || !!mail.headers.get("x-autoreply") || /^(out of office|automatic reply|auto(matic)?[- ]?reply)/i.test(mail.subject ?? ""),
    bounce, text: (mail.text ?? "").trim(), source: raw, date: mail.date ?? new Date(),
  };
}

/** Only what the person wrote, without the quoted message under it. */
export const newWords = (text: string) =>
  text.split(/\n(?:>|On .{5,200}wrote:|-{2,}\s*Original Message|From: |_{5,})/i)[0].split("\n").filter((l) => !l.startsWith(">")).join("\n").trim().slice(0, 1200);

export const wantsOut = (subject: string, text: string) => {
  const words = newWords(text);
  return /^\s*(stop|unsubscribe)\s*$/i.test(subject) || /^\W*(please\s+)?(stop|unsubscribe|remove me|opt out|take me off)\b/i.test(words) || (words.length < 200 && /\b(unsubscribe me|remove me from|stop emailing|stop sending|don'?t email|do not email|take me off)\b/i.test(words));
};

export async function handleIncoming(box: Mailbox, m: Incoming, known?: { contactId: string | null }) {
  if (!m.from || m.from === box.email.toLowerCase()) return;
  if (m.bounce) {
    const mentioned = m.source.match(/<[^<>\s]+@[^<>\s]+>/g) ?? [];
    const sent = await prisma.mailMessage.findFirst({ where: { mailboxId: box.id, messageId: { in: [...new Set([...m.refs, ...mentioned])].slice(0, 200) } } });
    const failed = /Final-Recipient:\s*rfc822;\s*<?([^\s<>;]+@[^\s<>;]+)/i.exec(m.source)?.[1]?.toLowerCase() ?? /X-Failed-Recipients:\s*([^\s,]+@[^\s,]+)/i.exec(m.source)?.[1]?.toLowerCase();
    const permanent = /\bStatus:\s*5\.\d/i.test(m.source) || (/\b55[0-4]\b/.test(m.source) && !/\bStatus:\s*4\.\d/i.test(m.source));
    if (!sent) return; // A bounce for mail we did not send says nothing about our list.
    if (permanent) {
      await prisma.mailMessage.update({ where: { id: sent.id }, data: { status: "BOUNCED", error: m.subject.slice(0, 200) } });
      const contact = sent.contactId ? await prisma.contact.findUnique({ where: { id: sent.contactId }, select: { id: true, email: true } }) : null;
      if (contact && (!failed || failed === contact.email)) await leave(contact.id, "BOUNCED", "Address does not exist");
    }
    return;
  }
  const sent = known ?? (m.refs.length ? await prisma.mailMessage.findFirst({ where: { mailboxId: box.id, messageId: { in: m.refs } }, select: { contactId: true } }) : null);
  const contact =
    (sent?.contactId ? await prisma.contact.findUnique({ where: { id: sent.contactId } }) : null) ??
    (await prisma.contact.findUnique({ where: { workspaceId_email: { workspaceId: box.workspaceId, email: m.from } } }));
  // Everything else in the inbox is private mail that has nothing to do with us. It is not stored.
  if (!contact || !(await prisma.mailMessage.count({ where: { mailboxId: box.id, contactId: contact.id } }))) return;
  if (wantsOut(m.subject, m.text)) {
    await leave(contact.id, "UNSUBSCRIBED", "Asked by reply");
    return;
  }
  if (m.auto) return; // An out-of-office is not an answer, so the sequence carries on.
  const fresh = await prisma.mailReply.createMany({
    data: [{ workspaceId: box.workspaceId, mailboxId: box.id, contactId: contact.id, messageId: m.messageId.slice(0, 500), fromEmail: m.from, subject: m.subject.slice(0, 300), snippet: newWords(m.text), receivedAt: m.date }],
    skipDuplicates: true,
  });
  if (!fresh.count) return;
  await prisma.enrollment.updateMany({ where: { contactId: contact.id, status: "ACTIVE" }, data: { status: "REPLIED" } });
  const lead = await prisma.lead.findFirst({ where: { workspaceId: box.workspaceId, email: contact.email } });
  if (!lead) await prisma.lead.create({ data: { workspaceId: box.workspaceId, name: contact.name ?? contact.email, email: contact.email, source: "Email reply", message: newWords(m.text).slice(0, 2000) } });
}

/** Reads what arrived since last time. The first visit only notes the place, so old mail is never read. */
export async function readReplies(box: Mailbox) {
  if (!box.readsReplies) return;
  if (box.kind === "google") return readGmail(box);
  if (box.kind === "microsoft") return readOutlook(box);
  if (box.kind !== "smtp" || !box.imapHost) return;
  const client = await imapFor(box);
  try {
    await client.connect();
    const lock = await client.getMailboxLock("INBOX", { readOnly: true });
    try {
      const info = client.mailbox;
      if (!info) return;
      const validity = String(info.uidValidity);
      if (box.imapUid === null || box.imapValidity !== validity) {
        await prisma.mailbox.update({ where: { id: box.id }, data: { imapUid: info.uidNext - 1, imapValidity: validity, lastSyncAt: new Date() } });
        return;
      }
      let last = box.imapUid;
      const list = (await client.search({ uid: `${box.imapUid + 1}:*` }, { uid: true })) || [];
      for (const uid of list.filter((u) => u > box.imapUid!).sort((a, b) => a - b).slice(0, 60)) {
        const message = await client.fetchOne(String(uid), { source: { maxLength: 200_000 } }, { uid: true });
        if (message && message.source) await handleIncoming(box, await parseIncoming(message.source)).catch((e) => console.error("Reply not handled:", e instanceof Error ? e.message : e));
        last = uid;
      }
      await prisma.mailbox.update({ where: { id: box.id }, data: { imapUid: last, lastSyncAt: new Date() } });
    } finally {
      lock.release();
    }
  } finally {
    await client.logout().catch(() => client.close());
  }
}

async function get<T>(url: string, token: string): Promise<T> {
  const res = await fetch(url, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`Reading mail: ${res.status}`);
  return res.json() as Promise<T>;
}

/** Only threads we started, or failure notices, are opened. Nothing else in the inbox is fetched. */
async function readGmail(box: Mailbox) {
  const since = box.lastSyncAt;
  const now = new Date();
  if (since) {
    const token = await accessFor(box);
    const base = "https://gmail.googleapis.com/gmail/v1/users/me/messages";
    const after = Math.floor(since.getTime() / 1000) - 60;
    const list = await get<{ messages?: { id: string; threadId: string }[] }>(`${base}?maxResults=60&q=${encodeURIComponent(`in:inbox after:${after}`)}`, token);
    const threads = new Map((await prisma.mailMessage.findMany({ where: { mailboxId: box.id, threadId: { in: (list.messages ?? []).map((m) => m.threadId) } }, select: { threadId: true, contactId: true } })).map((m) => [m.threadId!, m]));
    for (const m of list.messages ?? []) {
      const ours = threads.get(m.threadId);
      if (!ours) continue;
      const full = await get<{ raw: string }>(`${base}/${m.id}?format=raw`, token);
      const mail = await parseIncoming(Buffer.from(full.raw, "base64url"));
      if (mail.bounce) {
        if (ours.contactId && /\bStatus:\s*5\.\d/i.test(mail.source)) await bounced(box.id, ours.contactId);
      } else await handleIncoming(box, mail, ours);
    }
  }
  await prisma.mailbox.update({ where: { id: box.id }, data: { lastSyncAt: now } });
}

async function bounced(mailboxId: string, contactId: string) {
  const last = await prisma.mailMessage.findFirst({ where: { mailboxId, contactId, status: "SENT" }, orderBy: { createdAt: "desc" } });
  if (last) await prisma.mailMessage.update({ where: { id: last.id }, data: { status: "BOUNCED" } });
  await leave(contactId, "BOUNCED", "Address does not exist");
}

async function readOutlook(box: Mailbox) {
  const now = new Date();
  if (box.lastSyncAt) {
    const token = await accessFor(box);
    const base = "https://graph.microsoft.com/v1.0/me";
    const after = new Date(box.lastSyncAt.getTime() - MINUTE).toISOString();
    const list = await get<{ value: { id: string; from?: { emailAddress?: { address?: string } } }[] }>(`${base}/mailFolders/inbox/messages?$top=60&$select=id,from&$filter=${encodeURIComponent(`receivedDateTime ge ${after}`)}`, token);
    const senders = list.value.map((m) => m.from?.emailAddress?.address?.toLowerCase() ?? "");
    const written = new Set((await prisma.contact.findMany({ where: { workspaceId: box.workspaceId, email: { in: senders }, messages: { some: { mailboxId: box.id } } }, select: { email: true } })).map((c) => c.email));
    for (const m of list.value) {
      const from = m.from?.emailAddress?.address?.toLowerCase() ?? "";
      if (!written.has(from) && !/^(postmaster|mailer-daemon|microsoftexchange)/.test(from)) continue;
      const res = await fetch(`${base}/messages/${m.id}/$value`, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(20_000) });
      if (res.ok) await handleIncoming(box, await parseIncoming(Buffer.from(await res.arrayBuffer())));
    }
  }
  await prisma.mailbox.update({ where: { id: box.id }, data: { lastSyncAt: now } });
}

const MINUTE = 60_000;

/** The link is added here and never written by the AI, so it cannot be changed or made up. */
export const withBooking = (draft: string, url: string | undefined, name: string | null) => {
  if (!url || draft.includes(url)) return draft;
  const start = draft.trim() || `Hi${name ? ` ${name.trim().split(/\s+/)[0]}` : ""},\n\nThank you for getting back to me.`;
  return `${start}\n\nYou can pick a time that suits you here: ${url}`;
};

/** Says what one reply wants and drafts an answer. Returns false when the AI could not answer. */
export async function draftAnswer(id: string) {
  const r = await prisma.mailReply.findFirst({ where: { id, handledAt: null, intent: null }, include: { contact: { select: { name: true, messages: { where: { status: "SENT" }, orderBy: { createdAt: "desc" }, take: 1, include: { campaign: { select: { steps: true } } } } } } } });
  if (!r) return false;
  const w = await prisma.workspace.findUniqueOrThrow({ where: { id: r.workspaceId }, select: { brief: true, scan: true, answers: true } });
  const brief = w.brief as unknown as Brief | null;
  if (!brief) return true; // Nothing to write from, so the owner answers it themselves.
  const last = r.contact?.messages[0];
  const ours = (last?.campaign?.steps as unknown as { body: string }[] | undefined)?.[last?.step ?? 0]?.body ?? "";
  const name = r.contact?.name ?? null;
  const a = await draftReply({ brief, siteText: ((w.scan as unknown as ScanSummary | null)?.text ?? "").slice(0, 5000), ours, theirs: r.snippet, name }).catch(() => null);
  if (!a) return false; // The AI is busy. Left unlabelled, so the next turn tries again.
  const draft = a.intent === "interested" ? withBooking(a.draft, (w.answers as unknown as Answers | null)?.bookingUrl, name) : a.draft;
  await prisma.mailReply.updateMany({ where: { id: r.id, intent: null }, data: { intent: a.intent, draft: draft || null } });
  if (a.intent === "interested") await prisma.lead.updateMany({ where: { workspaceId: r.workspaceId, email: r.fromEmail, stage: { in: ["NEW", "CONTACTED"] } }, data: { stage: "QUALIFIED" } });
  return true;
}

/** Drafts answers to the newest replies that have none yet. */
export async function draftAnswers() {
  const waiting = await prisma.mailReply.findMany({ where: { handledAt: null, intent: null, receivedAt: { gt: new Date(Date.now() - 14 * 24 * 60 * MINUTE) } }, orderBy: { receivedAt: "desc" }, take: 3, select: { id: true } });
  // One failure usually means a limit, so the rest wait for the next turn too.
  for (const r of waiting) if (!(await draftAnswer(r.id))) break;
}
