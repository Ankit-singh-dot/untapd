import { prisma } from "@/lib/prisma";
import { handleIncoming, newWords, wantsOut } from "@/lib/mail/inbox";
import { leave } from "@/lib/mail/people";
import { replyDomain, service, webhookIsReal } from "@/lib/mail/service";

interface Event { type: string; data: { email_id: string; to?: string[]; from?: string; subject?: string; bounce?: { type?: string } } }
interface Received { from: string; to: string[]; subject?: string; text?: string | null; html?: string | null; headers?: Record<string, string>; message_id?: string; created_at?: string }

export async function POST(request: Request) {
  const body = await request.text();
  if (!webhookIsReal(request.headers, body)) return new Response(null, { status: 401 });
  const event = JSON.parse(body) as Event;

  if (event.type === "email.bounced" || event.type === "email.complained") {
    const sent = await prisma.mailMessage.findFirst({ where: { providerId: event.data.email_id }, include: { mailbox: true } });
    if (sent) {
      const complaint = event.type === "email.complained";
      await prisma.mailMessage.update({ where: { id: sent.id }, data: { status: "BOUNCED", error: complaint ? "Marked as spam" : "Bounced" } });
      if (sent.contactId && (complaint || !/transient|soft/i.test(event.data.bounce?.type ?? ""))) await leave(sent.contactId, complaint ? "UNSUBSCRIBED" : "BOUNCED", complaint ? "Marked as spam" : "Address does not exist");
      if (complaint) {
        const since = new Date(Date.now() - 30 * 86_400_000);
        const [bad, all] = await Promise.all([prisma.mailMessage.count({ where: { mailboxId: sent.mailboxId, error: "Marked as spam", createdAt: { gte: since } } }), prisma.mailMessage.count({ where: { mailboxId: sent.mailboxId, createdAt: { gte: since } } })]);
        // Google's ceiling is three in a thousand. On small numbers two complaints are already a pattern.
        if (bad >= 2 && bad / all > 0.003) await prisma.mailbox.update({ where: { id: sent.mailboxId }, data: { status: "paused", statusNote: `${bad} people marked your mail as spam. Change the list or the message before carrying on.` } });
      }
    }
  }

  if (event.type === "email.received" && replyDomain()) {
    const code = event.data.to?.map((t) => new RegExp(`reply-([0-9a-f]{20})@${replyDomain()!.replace(/\./g, "\\.")}`, "i").exec(t)?.[1]?.toLowerCase()).find(Boolean);
    const sent = code ? await prisma.mailMessage.findUnique({ where: { replyCode: code }, include: { mailbox: true, contact: true } }) : null;
    if (sent) {
      const m = await service<Received>(`/emails/receiving/${encodeURIComponent(event.data.email_id)}`);
      const header = (k: string) => Object.entries(m.headers ?? {}).find(([n]) => n.toLowerCase() === k)?.[1] ?? "";
      const text = (m.text ?? m.html?.replace(/<(style|script)[\s\S]*?<\/\1>/gi, " ").replace(/<br\s*\/?>|<\/p>/gi, "\n").replace(/<[^>]+>/g, " ") ?? "").trim();
      const from = (/<([^>]+)>/.exec(m.from)?.[1] ?? m.from).trim().toLowerCase();
      const auto = /auto-(replied|generated)/i.test(header("auto-submitted")) || /^(out of office|automatic reply|auto(matic)?[- ]?reply)/i.test(m.subject ?? "");
      const messageId = m.message_id ?? `<${event.data.email_id}@received>`;
      const fresh = !(await prisma.mailReply.count({ where: { mailboxId: sent.mailboxId, messageId } }));
      await handleIncoming(sent.mailbox, { messageId, from, subject: m.subject ?? "", refs: [], auto, bounce: false, text, source: "", date: m.created_at ? new Date(m.created_at) : new Date() }, { contactId: sent.contactId });
      // The owner still gets every answer in their own mailbox.
      if (fresh && !auto && !wantsOut(m.subject ?? "", text)) {
        await service("/emails", { method: "POST", key: `fwd-${event.data.email_id}`, body: { from: `"${(sent.contact?.name ?? from).replace(/["\\\r\n]/g, "")} via Untapd" <replies@${replyDomain()}>`, to: [sent.mailbox.email], reply_to: from, subject: m.subject || "Reply", text: `${newWords(text) || text.slice(0, 5000)}\n\n--\nAnswer this email and it goes straight to ${from}.` } }).catch((e) => console.error("Copy to owner:", e instanceof Error ? e.message : e));
      }
    }
  }
  return new Response(null, { status: 200 });
}
