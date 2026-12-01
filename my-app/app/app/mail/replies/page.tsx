import Link from "next/link";
import { Reveal } from "@/components/app/act";
import { Empty, PageHead } from "@/components/app/kit";
import { getWorkspace } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import type { Answers } from "@/lib/types";
import { getTimeZone, showDay, showTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import { AddReply, Booking, ReplyCard } from "./card";

export const maxDuration = 120;

const WANTS = [["interested", "Interested"], ["question", "Question"], ["later", "Not now"], ["no", "Said no"]] as const;
// The ones worth answering first come first.
const RANK: Record<string, number> = { interested: 0, question: 1, later: 3, no: 4 };

export default async function RepliesPage({ searchParams }: { searchParams: Promise<{ want?: string }> }) {
  const w = await getWorkspace();
  const tz = await getTimeZone();
  const want = (await searchParams).want;
  const chosen = WANTS.some(([k]) => k === want) ? want : undefined;
  const [list, counts, open] = await Promise.all([
    prisma.mailReply.findMany({ where: { workspaceId: w.id, ...(chosen ? { intent: chosen } : {}) }, orderBy: [{ handledAt: { sort: "desc", nulls: "first" } }, { receivedAt: "desc" }], take: 60, include: { contact: { select: { name: true } }, mailbox: { select: { email: true } } } }),
    prisma.mailReply.groupBy({ by: ["intent"], where: { workspaceId: w.id, handledAt: null }, _count: true }),
    prisma.mailReply.count({ where: { workspaceId: w.id, handledAt: null } }),
  ]);
  const waiting = (k: string) => counts.find((c) => c.intent === k)?._count ?? 0;
  const rank = (r: (typeof list)[number]) => (r.handledAt ? 9 : RANK[r.intent ?? ""] ?? 2);
  const sorted = [...list].sort((a, b) => rank(a) - rank(b));
  const booking = (w.answers as unknown as Answers | null)?.bookingUrl ?? "";
  return (
    <div className="max-w-4xl">
      <PageHead title={open ? `${open} to answer` : "Replies"}>Only answers to mail sent from here. The rest of your inbox is not stored. A reply stops the follow-ups, adds the person to Leads, and gets a drafted answer for you to check. Nothing is sent until you press send.</PageHead>
      <Reveal label="Add a reply" className="mb-6"><AddReply /></Reveal>
      <Booking url={booking} />
      {(list.length > 0 || chosen) && <nav aria-label="Filter replies" className="num flex flex-wrap gap-x-6 gap-y-2 border-t border-ink/15 py-4">{[["", "All", open] as const, ...WANTS.map(([k, l]) => [k, l, waiting(k)] as const)].map(([k, l, n]) => <Link key={l} href={k ? `/app/mail/replies?want=${k}` : "/app/mail/replies"} aria-current={(chosen ?? "") === k ? "page" : undefined} className={cn((chosen ?? "") === k ? "font-medium text-brand" : "quiet hover:text-ink")}>{l}{n ? ` ${n}` : ""}</Link>)}</nav>}
      {sorted.length ? sorted.map((r) => <ReplyCard key={`${r.id}-${r.intent}`} booking={booking} reply={{ id: r.id, who: r.contact?.name ?? r.fromEmail, email: r.fromEmail, to: r.mailbox.email, subject: r.subject, text: r.snippet, intent: r.intent, draft: r.draft ?? "", when: `${showDay(r.receivedAt, tz)}, ${showTime(r.receivedAt, tz)}`, done: !!r.handledAt }} />) : <Empty>{chosen ? "None here." : "No replies yet."}</Empty>}
    </div>
  );
}
