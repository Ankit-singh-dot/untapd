import { Reveal } from "@/components/app/act";
import { PageHead } from "@/components/app/kit";
import { getWorkspace } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import type { Health } from "@/lib/mail/domain";
import { capToday } from "@/lib/mail/providers";
import { sentToday } from "@/lib/mail/worker";
import { getTimeZone, showDay } from "@/lib/time";
import { dnsHost, replyDomain, serviceReady, type DnsRecord } from "@/lib/mail/service";
import { Connect, DomainCard } from "./connect";
import { Box, WeeklyReport } from "./forms";

const ERRORS: Record<string, string> = { declined: "The sign-in was cancelled.", admin: "Your company needs an administrator to allow this app. Ask whoever runs your Microsoft 365.", expired: "That sign-in took too long or came from another browser. Try again.", failed: "The sign-in did not finish. Make sure sending is ticked, then try again.", setup: "That sign-in is not switched on yet.", limit: "Five mailboxes is the limit.", unknown: "We do not know that provider." };

export default async function MailboxesPage({ searchParams }: { searchParams: Promise<{ error?: string; connected?: string }> }) {
  const { error, connected } = await searchParams;
  const w = await getWorkspace();
  const tz = await getTimeZone();
  const boxes = await prisma.mailbox.findMany({ where: { workspaceId: w.id }, orderBy: { createdAt: "asc" }, include: { tests: { orderBy: { createdAt: "desc" }, take: 8 } } });
  const domains = await Promise.all((await prisma.sendingDomain.findMany({ where: { workspaceId: w.id }, orderBy: { createdAt: "asc" } })).map(async (d) => ({ id: d.id, domain: d.domain, verified: !!d.claimed, records: d.records as unknown as DnsRecord[], host: d.claimed ? null : await dnsHost(d.domain) })));
  const ready = serviceReady();
  const rows = await Promise.all(boxes.map(async (b) => ({
    id: b.id, email: b.email, fromName: b.fromName, status: b.status, note: b.statusNote, kind: b.kind, reads: b.readsReplies || !!replyDomain(), dailyCap: b.dailyCap, cap: capToday(b), sent: await sentToday(b),
    startHour: b.startHour, endHour: b.endHour, weekdaysOnly: b.weekdaysOnly, signature: b.signature, address: b.address, timeZone: b.timeZone, health: b.health as unknown as Health | null,
    tests: b.tests.map((t) => ({ id: t.id, to: t.sentTo, landed: t.landed, when: showDay(t.createdAt, tz) })),
  })));
  return (
    <div className="max-w-5xl">
      <PageHead title={boxes.length ? "Mailboxes" : "Connect your mailbox"}>Mail goes out as you, from your own address. No password needed. A new mailbox starts at 15 a day and adds five each day, because a sudden burst is what gets senders blocked.</PageHead>
      {error && <p role="alert" className="mb-6 border-l-4 border-[#b91c1c] bg-white px-4 py-3">{ERRORS[error] ?? ERRORS.failed}</p>}
      {connected && <p role="status" className="mb-6 border-l-4 border-[#15803d] bg-white px-4 py-3">Connected. Add your postal address under Sending settings, then you can start.</p>}
      {boxes.length ? <Reveal label="Connect another" className="mb-10 max-w-3xl"><Connect ready={ready} /></Reveal> : <div className="sheet mb-10 max-w-3xl p-6 sm:p-8"><Connect ready={ready} /></div>}
      {domains.map((d) => <DomainCard key={d.id} d={d} />)}
      {rows.map((b) => <Box key={b.id} box={b} />)}
      {boxes.length > 0 && <WeeklyReport on={w.weeklyReport} to={boxes[0].email} />}
    </div>
  );
}
