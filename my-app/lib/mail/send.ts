import "server-only";
import MailComposer from "nodemailer/lib/mail-composer";
import type { Mailbox } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { explain, smtpFor } from "@/lib/mail/connect";
import { accessFor, SignInLost } from "@/lib/mail/oauth";
import { provider } from "@/lib/mail/providers";
import { service, ServiceError } from "@/lib/mail/service";

export interface Outgoing {
  to: { address: string; name?: string | null };
  subject: string; text: string; html?: string; headers?: Record<string, string>;
  messageId: string; replyTo?: string; after?: { messageId: string; threadId?: string | null } | null;
}

/** Why a message did not go, in the terms the engine acts on. "safe" means it certainly was not sent. */
export class NotSent extends Error {
  constructor(public kind: "signin" | "address" | "limit" | "reputation" | "busy" | "other", message: string, public safe: boolean) { super(message); }
}

export async function deliver(box: Mailbox, m: Outgoing): Promise<{ providerId?: string; threadId?: string }> {
  if (box.kind === "smtp") return viaSmtp(box, m);
  if (box.kind === "domain") return viaDomain(box, m);
  let token: string;
  try {
    token = await accessFor(box);
  } catch (error) {
    if (error instanceof SignInLost) throw new NotSent("signin", error.message, true);
    throw new NotSent("busy", "The sign-in service did not answer.", true);
  }
  const mime = await new MailComposer({
    from: { name: box.fromName, address: box.email }, to: m.to.name ? { name: m.to.name, address: m.to.address } : m.to.address,
    subject: m.subject, text: m.text, html: m.html, headers: m.headers, messageId: m.messageId, replyTo: m.replyTo,
    ...(m.after ? { inReplyTo: m.after.messageId, references: m.after.messageId } : {}),
  }).compile().build();
  const google = box.kind === "google";
  const res = await fetch(google ? "https://gmail.googleapis.com/gmail/v1/users/me/messages/send" : "https://graph.microsoft.com/v1.0/me/sendMail", {
    method: "POST", signal: AbortSignal.timeout(25_000),
    headers: { authorization: `Bearer ${token}`, "content-type": google ? "application/json" : "text/plain" },
    body: google ? JSON.stringify({ raw: mime.toString("base64url"), ...(m.after?.threadId ? { threadId: m.after.threadId } : {}) }) : mime.toString("base64"),
  }).catch(() => { throw new NotSent("other", "The connection dropped while sending.", false); });
  if (res.ok) {
    const json = google ? ((await res.json().catch(() => ({}))) as { id?: string; threadId?: string }) : {};
    return { providerId: json.id, threadId: json.threadId };
  }
  const text = (await res.text()).slice(0, 400);
  if (res.status === 401) {
    await prisma.mailbox.update({ where: { id: box.id }, data: { accessToken: null } });
    throw new NotSent("busy", "The sign-in needed renewing.", true);
  }
  if (res.status === 429 || /rateLimit|quota|dailyLimit|ErrorExceededMessageLimit|sending limit/i.test(text)) throw new NotSent("limit", text, true);
  if (res.status === 403 && /scope|permission|ErrorAccessDenied/i.test(text)) throw new NotSent("signin", "Permission to send was taken away. Connect again.", true);
  if (res.status === 400 && /invalid to|recipient/i.test(text)) throw new NotSent("address", text, true);
  if (res.status >= 500) throw new NotSent("other", text, false);
  throw new NotSent(/spam|blocked|suspend/i.test(text) ? "reputation" : "other", text, true);
}

async function viaSmtp(box: Mailbox, m: Outgoing) {
  try {
    const transport = await smtpFor(box);
    await transport.sendMail({
      from: { name: box.fromName, address: box.email }, to: m.to.name ? { name: m.to.name, address: m.to.address } : m.to.address,
      subject: m.subject, text: m.text, html: m.html, headers: m.headers, messageId: m.messageId, replyTo: m.replyTo,
      ...(m.after ? { inReplyTo: m.after.messageId, references: m.after.messageId } : {}),
    });
    transport.close();
    return {};
  } catch (error) {
    const e = error as { responseCode?: number; code?: string; message?: string; command?: string };
    const text = (e.message ?? String(error)).slice(0, 400);
    const code = e.responseCode ?? 0;
    if ((e.command === "RCPT TO" || e.code === "EENVELOPE") && code >= 550 && code <= 553 && !/spam|policy|block|limit|quota|relay/i.test(text)) throw new NotSent("address", text, true);
    if (e.code === "EAUTH" || /password|MAIL_SECRET|authenticate data/i.test(text)) throw new NotSent("signin", explain(error, provider(box.provider).help), true);
    if (["ETIMEDOUT", "ECONNECTION", "EDNS", "ECONNREFUSED"].includes(e.code ?? "") && e.command === "CONN") throw new NotSent("busy", "The mail server did not answer.", true);
    if (/limit|quota|too many|rate|exceed/i.test(text) || code === 421) throw new NotSent("limit", text, true);
    throw new NotSent(/spam|policy|block|reputation|blacklist/i.test(text) ? "reputation" : "other", text, code >= 400);
  }
}

async function viaDomain(box: Mailbox, m: Outgoing) {
  const domain = box.email.split("@")[1];
  // Asked every time: a domain that was released or claimed elsewhere must stop working at once.
  if (!(await prisma.sendingDomain.count({ where: { workspaceId: box.workspaceId, claimed: domain } }))) throw new NotSent("signin", "This domain is no longer verified here.", true);
  const quote = (s: string) => `"${s.replace(/["\\\r\n]/g, "")}"`;
  try {
    const sent = await service<{ id: string }>("/emails", {
      method: "POST", key: m.messageId.replace(/[<>]/g, ""),
      body: {
        from: `${quote(box.fromName)} <${box.email}>`, to: [m.to.address], subject: m.subject, text: m.text, html: m.html, reply_to: m.replyTo,
        headers: { ...m.headers, ...(m.after ? { "In-Reply-To": m.after.messageId, References: m.after.messageId } : {}) },
      },
    });
    return { providerId: sent.id };
  } catch (error) {
    if (!(error instanceof ServiceError)) throw new NotSent("other", "The connection dropped while sending.", false);
    if (error.status === 429) throw new NotSent("limit", error.message, true);
    if (error.status === 401 || error.status === 403) throw new NotSent("signin", error.message, true);
    if (error.status === 422 && /to\b.*(invalid|valid)|recipient/i.test(error.message)) throw new NotSent("address", error.message, true);
    throw new NotSent("other", error.message, error.status < 500);
  }
}
