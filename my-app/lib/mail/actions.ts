"use server";

import { randomBytes, randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireWorkspaceId } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { toJson } from "@/lib/json";
import type { Result } from "@/lib/actions";
import type { Answers, Brief, ScanSummary } from "@/lib/types";
import { marketRules, writeMails } from "@/lib/strategist";
import { getTimeZone } from "@/lib/time";
import { checkSteps, compose, merge, publicUrl } from "@/lib/mail/compose";
import { explain, imap, ownerKey, smtp } from "@/lib/mail/connect";
import { checkDomain, detectProvider, isFreeMail } from "@/lib/mail/domain";
import { EMAIL, importPeople, leave, readTable, tableFromFile, tableFromLink, type ImportResult } from "@/lib/mail/people";
import { draftAnswer, handleIncoming, wantsOut } from "@/lib/mail/inbox";
import { setOpener, untried, writeOpener, type OpenerData } from "@/lib/mail/openers";
import { PERMISSIONS, provider, PROVIDERS, TRIGGERS, type Step } from "@/lib/mail/providers";
import { deliver } from "@/lib/mail/send";
import { addServiceDomain, dnsHost, ownsDomain, replyDomain, service, waitingRecords } from "@/lib/mail/service";
import { newToken, seal } from "@/lib/mail/vault";

async function run(work: (workspaceId: string) => Promise<string | void>): Promise<Result> {
  const workspaceId = await requireWorkspaceId();
  try {
    const message = await work(workspaceId);
    revalidatePath("/app", "layout");
    return { ok: true, message: message ?? undefined };
  } catch (error) {
    if (error instanceof z.ZodError) return { ok: false, error: error.issues[0]?.message ?? "Check the form" };
    console.error(error instanceof Error ? error.message : error);
    const known = error instanceof Error && !error.constructor.name.startsWith("Prisma");
    return { ok: false, error: known ? error.message : "That did not save. Try again." };
  }
}
const must = (count: number) => {
  if (!count) throw new Error("That is no longer here. Refresh the page.");
};
const email = z.string().trim().toLowerCase().regex(EMAIL, "Check the email address");

// ---- Mailboxes ----

export async function guessProvider(address: string): Promise<string> {
  await requireWorkspaceId();
  const a = email.safeParse(address);
  return !a.success ? "other" : isFreeMail(a.data) ? "free" : detectProvider(a.data);
}

export async function connectMailbox(form: FormData) {
  return run(async (workspaceId) => {
    const f = z.object({
      email, password: z.string().min(1, "Enter the mailbox password").max(300), fromName: z.string().trim().min(1, "Enter the name people will see").max(80),
      provider: z.enum(PROVIDERS.map((p) => p.id) as [string, ...string[]]), address: z.string().trim().min(8, "Add your postal address. Marketing email must carry one.").max(300),
      smtpHost: z.string().trim().max(120).optional(), smtpPort: z.coerce.number().int().optional(), imapHost: z.string().trim().max(120).optional(), username: z.string().trim().max(200).optional(),
    }).parse(Object.fromEntries(form));
    const p = provider(f.provider);
    const own = f.provider === "other";
    if (own && !f.smtpHost) throw new Error("Enter the sending server");
    const [smtpHost, smtpPort] = own ? [f.smtpHost!.toLowerCase(), f.smtpPort || 465] : p.smtp;
    const imapServer = own ? (f.imapHost ? ([f.imapHost.toLowerCase(), 993] as const) : undefined) : p.imap;
    const login = { username: f.username || f.email, password: f.password };
    if ((await prisma.mailbox.count({ where: { workspaceId, email: { not: f.email } } })) >= 5) throw new Error("Five mailboxes is the limit.");

    try {
      const transport = await smtp({ host: smtpHost, port: smtpPort, ...login });
      await transport.verify();
      transport.close();
    } catch (error) {
      throw new Error(`Sending: ${explain(error, p.help)}`);
    }
    let reads = false;
    if (imapServer) {
      const client = await imap({ host: imapServer[0], port: imapServer[1], ...login });
      try {
        await client.connect();
        await client.logout();
        reads = true;
      } catch (error) {
        if (own) throw new Error(`Reading replies: ${explain(error, p.help)}`);
      }
    }
    const health = await checkDomain(f.email, f.provider);
    const data = {
      fromName: f.fromName, provider: f.provider, smtpHost, smtpPort, imapHost: reads ? imapServer![0] : null, imapPort: reads ? imapServer![1] : null,
      kind: "smtp", readsReplies: reads, accessToken: null, username: login.username, secret: seal(f.password, ownerKey({ workspaceId, email: f.email })), address: f.address,
      dailyCap: isFreeMail(f.email) ? Math.min(40, p.cap) : p.cap, status: "ok", statusNote: null, health: toJson(health), timeZone: await getTimeZone(),
    };
    await prisma.mailbox.upsert({ where: { workspaceId_email: { workspaceId, email: f.email } }, create: { workspaceId, email: f.email, signature: f.fromName, ...data }, update: { ...data, imapUid: null } });
    return reads ? "Connected. Sending and replies both work." : "Connected for sending. We could not open the inbox, so check replies in your mail app.";
  });
}

export async function updateMailbox(id: string, input: { fromName: string; signature: string; address: string; dailyCap: string; startHour: string; endHour: string; weekdaysOnly: boolean }) {
  return run(async (workspaceId) => {
    const d = z.object({
      fromName: z.string().trim().min(1).max(80), signature: z.string().trim().max(600), address: z.string().trim().min(8, "Add your postal address").max(300),
      dailyCap: z.coerce.number().int().min(5, "Send at least 5 a day").max(300, "300 a day is the most we allow from one mailbox"), startHour: z.coerce.number("Hours run from 0 to 24").int().min(0, "Hours run from 0 to 24").max(23, "Hours run from 0 to 24"), endHour: z.coerce.number("Hours run from 0 to 24").int().min(1, "Hours run from 0 to 24").max(24, "Hours run from 0 to 24"), weekdaysOnly: z.boolean(),
    }).refine((x) => x.endHour > x.startHour, "The end hour must be after the start").parse(input);
    must((await prisma.mailbox.updateMany({ where: { id, workspaceId }, data: d })).count);
    return "Saved";
  });
}
export async function setMailboxStatus(id: string, on: boolean) {
  return run(async (workspaceId) => {
    const b = await prisma.mailbox.findFirst({ where: { id, workspaceId } });
    if (!b) throw new Error("That mailbox is no longer here.");
    if (on && b.kind === "domain" && !(await prisma.sendingDomain.count({ where: { workspaceId, claimed: b.email.split("@")[1] } }))) throw new Error("Verify the domain first.");
    await prisma.mailbox.update({ where: { id }, data: { status: on ? "ok" : "paused", statusNote: null } });
  });
}
export async function removeMailbox(id: string) {
  return run(async (workspaceId) => must((await prisma.mailbox.deleteMany({ where: { id, workspaceId } })).count));
}
export async function recheckDomain(id: string) {
  return run(async (workspaceId) => {
    const box = await prisma.mailbox.findFirst({ where: { id, workspaceId } });
    if (!box) throw new Error("That mailbox is no longer here.");
    await prisma.mailbox.update({ where: { id }, data: { health: toJson(await checkDomain(box.email, box.provider)) } });
  });
}

export async function sendInboxTest(id: string, to: string, campaignId?: string) {
  return run(async (workspaceId) => {
    const target = email.parse(to);
    const box = await prisma.mailbox.findFirst({ where: { id, workspaceId } });
    if (!box) throw new Error("That mailbox is no longer here.");
    const today = await prisma.inboxTest.count({ where: { mailboxId: id, createdAt: { gte: new Date(Date.now() - 86_400_000) } } });
    if (today >= 15) throw new Error("Fifteen tests a day is the limit.");
    const campaign = campaignId ? await prisma.mailCampaign.findFirst({ where: { id: campaignId, workspaceId }, include: { list: { include: { contacts: { take: 1, include: { contact: true } } } } } }) : null;
    const step = (campaign?.steps as unknown as Step[] | undefined)?.[0] ?? { subject: "Quick check", body: "Hi {{first_name|there}},\n\nThis is a test to see where our mail lands. Could you reply with one word so I know it reached you?", waitDays: 0 };
    const sample = campaign?.list?.contacts[0]?.contact;
    const mail = compose(step, { email: target, name: sample?.name ?? box.fromName, data: sample?.data ?? {}, token: "test" }, box);
    await deliver(box, { to: { address: target }, subject: mail.subject, text: mail.text, html: mail.html, headers: mail.headers, messageId: `<${randomUUID()}@${box.email.split("@")[1]}>` });
    await prisma.inboxTest.create({ data: { mailboxId: id, sentTo: target } });
    return `Sent to ${target}. Open it there, then tell us where it landed.`;
  });
}
export async function recordTest(id: string, landed: string) {
  return run(async (workspaceId) => must((await prisma.inboxTest.updateMany({ where: { id, mailbox: { workspaceId } }, data: { landed: z.enum(["primary", "promotions", "spam", "missing"]).parse(landed) } })).count));
}
export async function setWeeklyReport(on: boolean) {
  return run(async (workspaceId) => { await prisma.workspace.update({ where: { id: workspaceId }, data: { weeklyReport: !!on } }); });
}

// ---- Verified domains: no password, only DNS records ----

export async function addDomain(form: FormData) {
  return run(async (workspaceId) => {
    const f = z.object({ email, fromName: z.string().trim().min(1, "Enter the name people will see").max(80), address: z.string().trim().min(8, "Add your postal address. Marketing email must carry one.").max(300) }).parse(Object.fromEntries(form));
    if (isFreeMail(f.email)) throw new Error("That is a free address, so there is no domain to verify. Use an address on your own domain.");
    const domain = f.email.split("@")[1];
    if (await prisma.sendingDomain.count({ where: { claimed: domain, workspaceId: { not: workspaceId } } })) throw new Error("Another workspace has already proved it owns this domain. Ask whoever set it up to invite you or release it.");
    if ((await prisma.sendingDomain.count({ where: { workspaceId, domain: { not: domain } } })) >= 3) throw new Error("Three domains is the limit.");
    if (!(await prisma.sendingDomain.count({ where: { workspaceId, domain } }))) {
      const made = await addServiceDomain(domain);
      const token = randomBytes(12).toString("hex");
      const records = [{ type: "TXT", name: "_untapd", value: `untapd=${token}`, what: "Proves the domain is yours" }, ...made.records];
      await prisma.sendingDomain.create({ data: { workspaceId, domain, serviceId: made.id, token, records: toJson(records) } });
    }
    const proved = await prisma.sendingDomain.count({ where: { workspaceId, claimed: domain } });
    const data = { fromName: f.fromName, address: f.address, kind: "domain", provider: "domain", readsReplies: false, status: proved ? "ok" : "waiting", statusNote: null, timeZone: await getTimeZone(), dailyCap: provider("domain").cap, smtpHost: "", smtpPort: 0, imapHost: null, username: "", secret: "", accessToken: null };
    await prisma.mailbox.upsert({ where: { workspaceId_email: { workspaceId, email: f.email } }, create: { workspaceId, email: f.email, signature: f.fromName, ...data }, update: data });
    return proved ? "Connected" : "Now add the records below, then press Check.";
  });
}

export async function checkSendingDomain(id: string) {
  return run(async (workspaceId) => {
    const d = await prisma.sendingDomain.findFirst({ where: { id, workspaceId } });
    if (!d) throw new Error("That domain is no longer here.");
    const [own, waiting] = await Promise.all([ownsDomain(d.domain, d.token), waitingRecords(d.serviceId)]);
    await prisma.sendingDomain.update({ where: { id }, data: { checkedAt: new Date() } });
    if (!own) throw new Error(`We cannot see the first record (_untapd) on ${d.domain} yet. Make sure it was added to ${d.domain} and not another domain. DNS usually takes a few minutes, sometimes an hour.`);
    if (waiting.length) throw new Error(`The domain is yours. Still waiting for: ${waiting.join(", ")}. This can take up to an hour after the records are added, so check again in a few minutes.`);
    try {
      await prisma.sendingDomain.update({ where: { id }, data: { claimed: d.domain, verifiedAt: new Date() } });
    } catch {
      throw new Error("Another workspace has already proved it owns this domain.");
    }
    const boxes = await prisma.mailbox.findMany({ where: { workspaceId, kind: "domain", email: { endsWith: `@${d.domain}` } } });
    for (const b of boxes) await prisma.mailbox.update({ where: { id: b.id }, data: { status: "ok", startedAt: new Date(), health: toJson(await checkDomain(b.email, "domain")) } });
    return "Verified. You can send from this domain now.";
  });
}

export async function removeDomain(id: string) {
  return run(async (workspaceId) => {
    const d = await prisma.sendingDomain.findFirst({ where: { id, workspaceId } });
    if (!d) throw new Error("That domain is no longer here.");
    await prisma.$transaction([prisma.sendingDomain.delete({ where: { id } }), prisma.mailbox.updateMany({ where: { workspaceId, kind: "domain", email: { endsWith: `@${d.domain}` } }, data: { status: "error", statusNote: "The domain was removed." } })]);
    // Kept at the service while any other workspace is still waiting on the same name.
    if (!(await prisma.sendingDomain.count({ where: { domain: d.domain } }))) await service(`/domains/${d.serviceId}`, { method: "DELETE" }).catch(() => {});
  });
}

export async function whereIsDns(domain: string) {
  await requireWorkspaceId();
  return /^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain) ? dnsHost(domain) : null;
}

// ---- People ----

const summary = (r: ImportResult) => {
  const n = (c: number, s: string) => (c ? `${c} ${s}` : "");
  return [`${r.added} added`, n(r.known, "already here"), n(r.duplicates, "repeated"), n(r.invalid, "not an email address"), n(r.dead, "on domains that cannot receive mail, left out"), n(r.optedOut, "have left or bounced before, so will not be mailed"), n(r.role, "are shared addresses like info@"), r.cut ? "only the first 5,000 rows were read" : ""].filter(Boolean).join(", ") + ".";
};

export async function importList(form: FormData) {
  return run(async (workspaceId) => {
    const f = z.object({ name: z.string().trim().min(1, "Name the list").max(80), permission: z.enum(PERMISSIONS.map((p) => p.id) as [string, ...string[]], "Say how you know these people"), link: z.string().trim().max(600).optional(), paste: z.string().max(400_000).optional() }).parse({ name: form.get("name"), permission: form.get("permission"), link: form.get("link") ?? undefined, paste: form.get("paste") ?? undefined });
    if (f.permission === "bought") throw new Error("We do not send to bought or scraped lists. GoDaddy, Hostinger and the rest close mailboxes for it, and one bad list can put your whole domain in spam. Start with people who know you, even if it is only twenty.");
    const file = form.get("file");
    const table = file instanceof File && file.size ? await tableFromFile(file) : f.link ? await tableFromLink(f.link) : f.paste?.trim() ? f.paste.trim().split(/\r?\n/).map((l) => { const at = l.match(/^(.*?)<([^>]+)>\s*$/); return at ? [at[1].trim(), at[2].trim()] : l.split(/[,;\t]/); }) : null;
    if (!table) throw new Error("Add a file, a Google Sheet link, or paste some addresses");
    const pasted = !(file instanceof File && file.size) && !f.link;
    const parsed = readTable(pasted && !/email/i.test(table[0].join(" ")) && table.some((r) => r.length === 2) ? [["name", "email"], ...table.map((r) => (r.length === 2 && EMAIL.test(r[0].trim()) ? [r[1], r[0]] : r.length === 1 ? ["", r[0]] : r))] : table);
    if (!parsed.rows.length) throw new Error("There were no valid email addresses in that sheet");
    const list = await prisma.mailList.create({ data: { workspaceId, name: f.name, permission: f.permission, sheetUrl: f.link && !(file instanceof File && file.size) ? f.link : null, fields: parsed.fields, syncedAt: new Date() } });
    return summary(await importPeople(workspaceId, list.id, parsed));
  });
}
export async function syncList(id: string) {
  return run(async (workspaceId) => {
    const list = await prisma.mailList.findFirst({ where: { id, workspaceId } });
    if (!list?.sheetUrl) throw new Error("This list is not linked to a sheet.");
    const parsed = readTable(await tableFromLink(list.sheetUrl));
    const result = await importPeople(workspaceId, id, parsed);
    await prisma.mailList.update({ where: { id }, data: { fields: [...new Set([...list.fields, ...parsed.fields])].slice(0, 20), syncedAt: new Date() } });
    // New rows join campaigns that are already running on this list.
    for (const c of await prisma.mailCampaign.findMany({ where: { workspaceId, listId: id, trigger: "LIST", status: { in: ["RUNNING", "PAUSED"] } }, select: { id: true } })) await enrol(c.id, id);
    return summary(result);
  });
}
export async function removeList(id: string) {
  return run(async (workspaceId) => {
    if (await prisma.mailCampaign.count({ where: { workspaceId, listId: id, status: "RUNNING" } })) throw new Error("A running campaign uses this list. Pause it first.");
    must((await prisma.mailList.deleteMany({ where: { id, workspaceId } })).count);
  });
}
export async function stopContact(id: string) {
  return run(async (workspaceId) => {
    must(await prisma.contact.count({ where: { id, workspaceId } }));
    await leave(id, "UNSUBSCRIBED", "Stopped by you");
  });
}

/** Public: the token in the message is the permission. */
export async function unsubscribe(token: string) {
  const contact = await prisma.contact.findUnique({ where: { token: String(token) }, select: { id: true } });
  if (contact) await leave(contact.id, "UNSUBSCRIBED", "Unsubscribed");
}

// ---- Campaigns ----

async function enrol(campaignId: string, listId: string) {
  const people = await prisma.listContact.findMany({ where: { listId, contact: { status: "ACTIVE" } }, select: { contactId: true } });
  for (let i = 0; i < people.length; i += 1000) await prisma.enrollment.createMany({ data: people.slice(i, i + 1000).map((p) => ({ campaignId, contactId: p.contactId })), skipDuplicates: true });
  return people.length;
}

export async function createMailCampaign(form: FormData): Promise<Result> {
  let id = "";
  const result = await run(async (workspaceId) => {
    const f = z.object({ purpose: z.string().trim().min(8, "Say what the email should achieve").max(800), trigger: z.enum(Object.keys(TRIGGERS) as [string, ...string[]]), listId: z.string().optional(), count: z.coerce.number().int().min(1).max(4) }).parse(Object.fromEntries(form));
    const list = f.trigger === "LIST" ? await prisma.mailList.findFirst({ where: { id: f.listId ?? "", workspaceId } }) : null;
    if (f.trigger === "LIST" && !list) throw new Error("Choose a list. Add one under People if you have none.");
    const w = await prisma.workspace.findUniqueOrThrow({ where: { id: workspaceId }, include: { preferences: true, mailboxes: { orderBy: { createdAt: "asc" }, take: 1 } } });
    const brief = w.brief as unknown as Brief | null;
    if (!brief) throw new Error("Set up your brand first, so there is something true to write from.");
    const scan = w.scan as unknown as ScanSummary | null;
    const how = list?.permission === "customers" ? "The reader is a past customer." : list?.permission === "signups" ? "The reader signed up or enquired." : list?.permission === "known" ? "The reader has met or talked with the company before." : f.trigger === "NEW_LEAD" ? "The reader has just sent an enquiry." : f.trigger === "WON" ? "The reader has just become a customer." : f.trigger === "QUIET" ? "The reader enquired, got a reply, and has gone quiet." : "The reader does not know the company. Say plainly who you are and why them.";
    const steps = await writeMails({ brief, answers: w.answers as unknown as Answers | null, purpose: f.purpose, trigger: how, count: f.count, fields: (list?.fields ?? (f.trigger === "LIST" ? [] : ["company"])).slice(0, 6), avoid: w.preferences?.avoidWords ?? [], market: marketRules(w.preferences), siteText: scan?.text ?? "" });
    const c = await prisma.mailCampaign.create({ data: { workspaceId, name: f.purpose.split(/[.\n]/)[0].replace(/^(.{20,48})\s.*$/, "$1"), trigger: f.trigger, listId: list?.id, mailboxId: w.mailboxes[0]?.id, steps: toJson(steps) } });
    id = c.id;
  });
  if (result.ok) redirect(`/app/mail/${id}`);
  return result;
}

const stepsSchema = z.array(z.object({ subject: z.string().trim().max(150), body: z.string().trim().max(6000), waitDays: z.coerce.number().int().min(0).max(30), flags: z.array(z.string().max(300)).max(8).optional() })).min(1).max(6);

export async function saveMailCampaign(id: string, input: { name: string; mailboxId: string; steps: Step[] }) {
  return run(async (workspaceId) => {
    const name = z.string().trim().min(1, "Name the campaign").max(100).parse(input.name);
    const steps = stepsSchema.parse(input.steps).map((s, i) => ({ ...s, waitDays: i === 0 ? 0 : Math.max(1, s.waitDays) }));
    const c = await prisma.mailCampaign.findFirst({ where: { id, workspaceId } });
    if (!c) throw new Error("That campaign is no longer here.");
    if (c.status === "RUNNING") throw new Error("Pause the campaign before changing it.");
    if (input.mailboxId) must(await prisma.mailbox.count({ where: { id: input.mailboxId, workspaceId } }));
    await prisma.mailCampaign.update({ where: { id }, data: { name, mailboxId: input.mailboxId || null, steps: toJson(steps) } });
    return "Saved";
  });
}

export async function startMailCampaign(id: string) {
  return run(async (workspaceId) => {
    const c = await prisma.mailCampaign.findFirst({ where: { id, workspaceId }, include: { mailbox: true, list: true } });
    if (!c) throw new Error("That campaign is no longer here.");
    if (!c.mailbox) throw new Error("Choose which mailbox to send from.");
    if (c.mailbox.status !== "ok") throw new Error("That mailbox is paused. Fix it under Mailboxes first.");
    if (!c.mailbox.address) throw new Error("Add your postal address under Mailboxes. Marketing email must carry one.");
    if (c.trigger === "LIST" && !c.list) throw new Error("This campaign's list was removed.");
    if (!publicUrl() && !c.mailbox.readsReplies && !replyDomain()) throw new Error("People would have no way to unsubscribe. Set NEXT_PUBLIC_APP_URL to the live https address first, or use a mailbox whose replies we can read.");
    // Checked again at the moment of sending: a broken SPF record means every message starts in spam.
    const health = await checkDomain(c.mailbox.email, c.mailbox.provider);
    await prisma.mailbox.update({ where: { id: c.mailbox.id }, data: { health: toJson(health) } });
    if (c.mailbox.kind !== "domain" && !health.ready && !isFreeMail(c.mailbox.email)) throw new Error(`Fix this first, or your mail will land in spam: ${health.items.filter((i) => !i.ok && !i.unsure && i.id !== "dmarc").map((i) => i.title).join(", ")}. The exact record is under Mailboxes.`);
    const steps = c.steps as unknown as Step[];
    const stop = checkSteps(steps, c.list?.fields ?? ["company"]).find((x) => x.level === "stop");
    if (stop) throw new Error(stop.text);
    if (c.trigger === "LIST" && !(await enrol(id, c.listId!))) throw new Error("There is nobody on this list to write to.");
    if (c.list?.permission === "chosen" && c.mailbox.dailyCap > 25) await prisma.mailbox.update({ where: { id: c.mailbox.id }, data: { dailyCap: 25 } });
    await prisma.mailCampaign.update({ where: { id }, data: { status: "RUNNING", startedAt: c.startedAt ?? new Date() } });
    return c.list?.permission === "chosen" ? "Started. Because these people do not know you yet, this mailbox now sends at most 25 a day." : "Started";
  });
}
export async function pauseMailCampaign(id: string) {
  return run(async (workspaceId) => must((await prisma.mailCampaign.updateMany({ where: { id, workspaceId, status: "RUNNING" }, data: { status: "PAUSED" } })).count));
}
export async function removeMailCampaign(id: string): Promise<Result> {
  const result = await run(async (workspaceId) => must((await prisma.mailCampaign.deleteMany({ where: { id, workspaceId, status: { not: "RUNNING" } } })).count));
  if (result.ok) redirect("/app/mail");
  return result;
}

export async function previewMail(id: string, steps: Step[]) {
  const workspaceId = await requireWorkspaceId();
  const c = await prisma.mailCampaign.findFirst({ where: { id, workspaceId }, include: { list: { include: { contacts: { where: { contact: { status: "ACTIVE" } }, take: 1, include: { contact: true } } } } } });
  if (!c) return null;
  const person = c.list?.contacts[0]?.contact ?? { email: "riya@example.com", name: "Riya Kapoor", data: { company: "Kapoor Studio" }, token: newToken() };
  const safe = stepsSchema.safeParse(steps);
  if (!safe.success) return null;
  return { to: person.name ? `${person.name} <${person.email}>` : person.email, mails: safe.data.map((s) => ({ subject: merge(s.subject, person).text, body: merge(s.body, person).text })), checks: checkSteps(safe.data, c.list?.fields ?? ["company"]) };
}

// ---- A personal first line for each person ----

async function openerList(workspaceId: string, campaignId: string) {
  const c = await prisma.mailCampaign.findFirst({ where: { id: campaignId, workspaceId }, select: { name: true, listId: true, steps: true } });
  if (!c?.listId) throw new Error("Personal lines need a campaign that goes to a list.");
  return { ...c, listId: c.listId };
}

/** A few people at a time, so one request never runs long. The screen calls it until none are left. */
export async function writeOpeners(campaignId: string): Promise<Result & { left?: number }> {
  let left = 0;
  const result = await run(async (workspaceId) => {
    const c = await openerList(workspaceId, campaignId);
    const people = await prisma.contact.findMany({ where: { workspaceId, status: "ACTIVE", lists: { some: { listId: c.listId } } }, orderBy: { createdAt: "asc" }, select: { id: true, email: true, data: true } });
    const todo = people.filter((p) => untried((p.data ?? {}) as OpenerData));
    const first = (c.steps as unknown as Step[])[0];
    const purpose = `${c.name}. ${(first?.body ?? "").replace(/\{\{[^}]*\}\}/g, "").slice(0, 400)}`;
    const batch = todo.slice(0, 3);
    const done = await Promise.allSettled(batch.map(async (p) => {
      const o = await writeOpener({ email: p.email, data: (p.data ?? {}) as Record<string, string> }, purpose);
      await setOpener(workspaceId, p.id, "note" in o ? { opener_note: o.note } : { opener_draft: o.line, opener_quote: o.quote, opener_page: o.page });
    }));
    const failed = done.filter((d): d is PromiseRejectedResult => d.status === "rejected");
    if (batch.length && failed.length === batch.length) throw failed[0].reason;
    left = todo.length - (batch.length - failed.length);
  });
  return result.ok ? { ...result, left } : result;
}

/** An empty line means this person gets the normal message. */
export async function approveOpener(contactId: string, line: string) {
  return run(async (workspaceId) => {
    const text = z.string().trim().max(300, "Keep the line under 300 characters").parse(line).replace(/\s+/g, " ");
    if (/\{\{|\}\}/.test(text)) throw new Error("Tags cannot be used inside a personal line.");
    must(await setOpener(workspaceId, contactId, text ? { opener: text, opener_draft: "", opener_note: "" } : { opener: "", opener_draft: "", opener_note: "Normal email" }));
  });
}
export async function approveAllOpeners(campaignId: string) {
  return run(async (workspaceId) => {
    const c = await openerList(workspaceId, campaignId);
    const count = await prisma.$executeRaw`UPDATE "Contact" SET "data" = "data" || jsonb_build_object('opener', "data"->>'opener_draft', 'opener_draft', '') WHERE "workspaceId" = ${workspaceId} AND COALESCE("data"->>'opener_draft', '') <> '' AND "id" IN (SELECT "contactId" FROM "ListContact" WHERE "listId" = ${c.listId})`;
    return `${count} approved`;
  });
}
export async function retryOpener(contactId: string) {
  return run(async (workspaceId) => must(await setOpener(workspaceId, contactId, { opener: "", opener_draft: "", opener_quote: "", opener_page: "", opener_note: "" })));
}

// ---- Replies ----

export async function handleReply(id: string, done: boolean) {
  return run(async (workspaceId) => must((await prisma.mailReply.updateMany({ where: { id, workspaceId }, data: { handledAt: done ? new Date() : null } })).count));
}
/** For answers that reached the owner's own inbox. Treated exactly like one we received ourselves. */
export async function addReply(form: FormData) {
  return run(async (workspaceId) => {
    const f = z.object({ email, text: z.string().trim().min(1, "Paste what they wrote").max(6000) }).parse(Object.fromEntries(form));
    const sent = await prisma.mailMessage.findFirst({ where: { workspaceId, status: "SENT", contact: { email: f.email } }, orderBy: { createdAt: "desc" }, include: { mailbox: true } });
    if (!sent?.contactId) throw new Error("No campaign email has gone to that address from here.");
    const messageId = `<manual-${randomUUID()}@untapd>`;
    const subject = /^re:/i.test(sent.subject) ? sent.subject : `Re: ${sent.subject}`;
    await handleIncoming(sent.mailbox, { messageId, from: f.email, subject, refs: [], auto: false, bounce: false, text: f.text, source: "", date: new Date() }, { contactId: sent.contactId });
    if (wantsOut(subject, f.text)) return "They asked to stop, so they will not be mailed again.";
    const saved = await prisma.mailReply.findUnique({ where: { mailboxId_messageId: { mailboxId: sent.mailboxId, messageId } }, select: { id: true } });
    if (!saved) throw new Error("That reply could not be added. Check the address and the text.");
    const drafted = await draftAnswer(saved.id).catch(() => false);
    return drafted ? "Added. Their follow-ups have stopped." : "Added. Their follow-ups have stopped. The writer is busy, so a drafted answer may come later.";
  });
}

export async function saveBooking(form: FormData) {
  return run(async (workspaceId) => {
    const given = z.string().trim().max(400).parse(form.get("url") ?? "");
    let url = "";
    if (given) {
      try {
        const u = new URL(/^https?:\/\//i.test(given) ? given : `https://${given}`);
        if (u.protocol !== "https:" || !u.hostname.includes(".") || u.username) throw new Error();
        url = u.href;
      } catch {
        throw new Error("Paste the full https link to your booking page.");
      }
    }
    // Only on a workspace that has been set up: other screens expect the rest of the answers to be there.
    const count = await prisma.$executeRaw`UPDATE "Workspace" SET "answers" = "answers" || ${JSON.stringify({ bookingUrl: url })}::jsonb WHERE "id" = ${workspaceId} AND jsonb_typeof("answers") = 'object'`;
    if (!count) throw new Error("Set up your brand first.");
    return url ? "Saved. Interested replies now get this link in their draft." : "Removed";
  });
}

export async function answerReply(id: string, text: string) {
  return run(async (workspaceId) => {
    const body = z.string().trim().min(2, "Write an answer").max(6000).parse(text);
    const r = await prisma.mailReply.findFirst({ where: { id, workspaceId }, include: { mailbox: true, contact: true } });
    if (!r) throw new Error("That reply is no longer here.");
    const messageId = `<${randomUUID()}@${r.mailbox.email.split("@")[1]}>`;
    const subject = /^re:/i.test(r.subject) ? r.subject : `Re: ${r.subject}`;
    if (/\[[^\]]{2,60}\]/.test(body)) throw new Error("Fill in the blank in brackets first.");
    const replies = replyDomain();
    const replyCode = !r.mailbox.readsReplies && replies ? randomBytes(10).toString("hex") : null;
    const sent = await deliver(r.mailbox, { to: { address: r.fromEmail }, subject, text: [body, r.mailbox.signature].filter(Boolean).join("\n\n"), messageId, replyTo: replyCode ? `reply-${replyCode}@${replies}` : undefined, after: r.messageId.startsWith("<manual-") ? null : { messageId: r.messageId } });
    await prisma.mailMessage.create({ data: { workspaceId, mailboxId: r.mailboxId, contactId: r.contactId, messageId, subject: subject.slice(0, 300), status: "SENT", replyCode, ...sent } });
    await prisma.mailReply.update({ where: { id }, data: { handledAt: new Date() } });
    await prisma.lead.updateMany({ where: { workspaceId, email: r.fromEmail, stage: "NEW" }, data: { stage: "CONTACTED" } });
    return "Sent";
  });
}
