import { ActButton } from "@/components/app/act";
import { Empty, PageHead, Section } from "@/components/app/kit";
import { removeList, stopContact, syncList } from "@/lib/mail/actions";
import { getWorkspace } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PERMISSIONS } from "@/lib/mail/providers";
import { getTimeZone, showDay } from "@/lib/time";
import { ImportForm } from "./import-form";

const STATE: Record<string, string> = { ACTIVE: "", UNSUBSCRIBED: "Left", BOUNCED: "Bounced", INVALID: "Not valid" };

export default async function PeoplePage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const w = await getWorkspace();
  const tz = await getTimeZone();
  const q = (await searchParams).q?.slice(0, 80) ?? "";
  const mine = { workspaceId: w.id };
  const [lists, total, gone, people] = await Promise.all([
    prisma.mailList.findMany({ where: mine, orderBy: { createdAt: "desc" }, include: { _count: { select: { contacts: true } } } }),
    prisma.contact.count({ where: { ...mine, status: "ACTIVE" } }),
    prisma.contact.count({ where: { ...mine, status: { not: "ACTIVE" } } }),
    prisma.contact.findMany({ where: { ...mine, ...(q ? { OR: [{ email: { contains: q, mode: "insensitive" } }, { name: { contains: q, mode: "insensitive" } }] } : {}) }, orderBy: { createdAt: "desc" }, take: 60 }),
  ]);
  return (
    <div className="space-y-14">
      <div>
        <PageHead title={total ? `${total.toLocaleString()} people` : "People"}>{gone ? `${gone} more have left or bounced. They are kept only so they are never mailed again.` : "Hand over the sheet you already have. We find the email and name columns, remove repeats and dead addresses, and keep every other column for personal touches."}</PageHead>
        <div className="sheet max-w-4xl p-5 sm:p-6"><ImportForm /></div>
      </div>
      {lists.length > 0 && <Section title="Lists"><ul>{lists.map((l) => (
        <li key={l.id} className="flex flex-wrap items-center justify-between gap-4 border-t border-ink/10 py-4">
          <div><p className="text-lg font-medium">{l.name}</p><p className="quiet num text-[0.9375rem]">{l._count.contacts} people. {PERMISSIONS.find((p) => p.id === l.permission)?.label}.{l.sheetUrl && l.syncedAt ? ` Linked sheet, read ${showDay(l.syncedAt, tz)}.` : ""}{l.fields.length ? ` Columns: ${l.fields.join(", ")}.` : ""}</p></div>
          <div className="flex gap-2">{l.sheetUrl && <ActButton run={syncList.bind(null, l.id)} busy="Reading…">Read sheet again</ActButton>}<ActButton run={removeList.bind(null, l.id)} confirm="Remove this list? The people stay, the list goes.">Remove</ActButton></div>
        </li>
      ))}</ul></Section>}
      {(people.length > 0 || q) && <Section title="Everyone" aside={<form className="flex gap-2"><input name="q" defaultValue={q} aria-label="Search people" className="field !w-56" placeholder="Name or email" /><button className="btn btn-line">Search</button></form>}>
        {people.length ? <ul>{people.map((p) => <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 border-t border-ink/10 py-2.5"><span className="min-w-0"><span className="font-medium">{p.name ?? p.email}</span>{p.name && <span className="quiet">, {p.email}</span>}</span><span className="quiet flex items-center gap-4 text-[0.9375rem]">{[STATE[p.status], p.note].filter(Boolean).join(", ")}{p.status === "ACTIVE" && <ActButton className="btn btn-text text-[0.9375rem]" run={stopContact.bind(null, p.id)} confirm={`Stop all email to ${p.email}?`}>Stop</ActButton>}</span></li>)}</ul> : <Empty>No one matches “{q}”.</Empty>}
      </Section>}
    </div>
  );
}
