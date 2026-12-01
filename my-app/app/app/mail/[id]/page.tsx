import { notFound } from "next/navigation";
import { getWorkspace } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { checkSteps } from "@/lib/mail/compose";
import { openerRows } from "@/lib/mail/openers";
import { capToday, TRIGGERS, type Step } from "@/lib/mail/providers";
import { getTimeZone, showDay, showTime } from "@/lib/time";
import { Writer } from "./writer";

// Reading sites and writing lines takes longer than an ordinary save.
export const maxDuration = 120;

export default async function MailCampaignPage({ params }: { params: Promise<{ id: string }> }) {
  const w = await getWorkspace();
  const tz = await getTimeZone();
  const c = await prisma.mailCampaign.findFirst({ where: { id: (await params).id, workspaceId: w.id }, include: { list: { select: { name: true, fields: true, permission: true } } } });
  if (!c) notFound();
  const [boxes, states, messages, onList] = await Promise.all([
    prisma.mailbox.findMany({ where: { workspaceId: w.id }, orderBy: { createdAt: "asc" } }),
    prisma.enrollment.groupBy({ by: ["status"], where: { campaignId: c.id }, _count: true }),
    prisma.mailMessage.findMany({ where: { campaignId: c.id }, orderBy: { createdAt: "desc" }, take: 30, include: { contact: { select: { email: true, name: true } } } }),
    c.listId ? prisma.listContact.count({ where: { listId: c.listId, contact: { status: "ACTIVE" } } }) : 0,
  ]);
  const openers = c.listId ? await openerRows(c.listId) : null;
  const steps = c.steps as unknown as Step[];
  const fields = c.list?.fields ?? ["company"];
  const box = boxes.find((b) => b.id === c.mailboxId);
  // How long the first email takes to reach everyone, given the ramp-up.
  const now = new Date();
  let days = 0;
  if (box && onList) for (let left = onList; left > 0 && days < 365; days++) left -= capToday(box, new Date(now.getTime() + days * 86_400_000));
  return (
    <Writer
      campaign={{ id: c.id, name: c.name, status: c.status, mailboxId: c.mailboxId ?? "", steps, audience: c.trigger === "LIST" ? `${c.list?.name ?? "List removed"}, ${onList} people` : TRIGGERS[c.trigger].detail, fields, stranger: c.list?.permission === "chosen" }}
      boxes={boxes.map((b) => ({ id: b.id, email: b.email, ok: b.status === "ok", note: b.statusNote }))}
      checks={checkSteps(steps, fields)}
      openers={openers}
      pace={days ? `At this mailbox's pace the first email takes about ${days} sending ${days === 1 ? "day" : "days"}.` : ""}
      people={Object.fromEntries(states.map((s) => [s.status, s._count]))}
      messages={messages.map((m) => ({ id: m.id, to: m.contact?.name ?? m.contact?.email ?? "Removed", step: m.step + 1, status: m.status, error: m.error, when: `${showDay(m.createdAt, tz)}, ${showTime(m.createdAt, tz)}` }))}
    />
  );
}
