import Link from "next/link";
import { headers } from "next/headers";
import { ActButton, ActForm, Copy, Reveal } from "@/components/app/act";
import { Empty, PageHead, Section } from "@/components/app/kit";
import { addLead, createForm, setFormLive, starterForm } from "@/lib/actions";
import { getWorkspace } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { dayKey, getTimeZone, showDay } from "@/lib/time";
import { Board } from "./board";

export default async function LeadsPage() {
  const w = await getWorkspace();
  const tz = await getTimeZone();
  const h = await headers();
  const origin = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ?? `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
  const [leads, forms, pictures] = await Promise.all([
    prisma.lead.findMany({ where: { workspaceId: w.id }, orderBy: { createdAt: "desc" }, take: 500 }),
    prisma.leadForm.findMany({ where: { workspaceId: w.id }, orderBy: { createdAt: "desc" }, include: { _count: { select: { leads: true } } } }),
    prisma.mediaAsset.findMany({ where: { brandKit: { workspaceId: w.id }, archived: false, data: { not: null } }, select: { id: true, description: true }, take: 30 }),
  ]);
  const fresh = leads.filter((l) => l.stage === "NEW").length;
  const open = leads.filter((l) => !["WON", "LOST"].includes(l.stage)).length;
  return (
    <div className="space-y-14">
      <div>
        <PageHead title={leads.length ? (fresh ? `${fresh} new, ${open} open` : open ? `${open} open` : "No open leads") : "Leads"} action={leads.length > 0 && <a className="btn btn-line" href="/api/export/leads">Spreadsheet</a>}>Reply to new ones within the hour if you can. It changes the odds more than any post will.</PageHead>
        <Reveal label="Add a lead" className="mb-8 max-w-4xl">
          <ActForm action={addLead} submit="Add lead">
            <div className="grid gap-4 sm:grid-cols-3">
              <label><span className="label">Name</span><input name="name" required maxLength={120} className="field" /></label>
              <label><span className="label">Email</span><input name="email" type="email" className="field" /></label>
              <label><span className="label">Phone</span><input name="phone" maxLength={40} className="field" /></label>
              <label><span className="label">Company</span><input name="company" maxLength={120} className="field" /></label>
              <label><span className="label">Where from?</span><input name="source" maxLength={80} className="field" placeholder="Referral, LinkedIn, walk-in" /></label>
              <label><span className="label">Worth</span><input name="value" inputMode="numeric" className="field" /></label>
            </div>
          </ActForm>
        </Reveal>
        {leads.length ? <Board leads={leads.map((l) => ({ id: l.id, name: l.name, email: l.email, phone: l.phone, company: l.company, message: l.message, source: l.source, stage: l.stage, value: l.value, notes: l.notes ?? "", followUp: l.followUpAt ? dayKey(l.followUpAt, tz) : "", added: showDay(l.createdAt, tz) }))} /> : <Empty>No leads yet. Make an enquiry form below and put its link in your posts, bio and email signature. Anyone who fills it in shows up here.</Empty>}
      </div>
      <Section title="Enquiry forms" aside="A page of your own, in your colours">
        <div className="mb-6 flex flex-wrap items-start gap-3">
          {forms.length === 0 && <ActButton className="btn btn-main" run={starterForm} busy="Making it…">Make one for me</ActButton>}
          <Reveal label="New form" className="max-w-4xl flex-1">
            <ActForm action={createForm} submit="Create form">
              <label className="block"><span className="label">Heading</span><input name="title" required maxLength={100} className="field" placeholder="Book a free planning visit" /></label>
              <label className="block"><span className="label">A sentence or two underneath</span><textarea name="intro" required maxLength={500} className="field" /></label>
              <div className="grid gap-4 sm:grid-cols-3">
                <label><span className="label">One extra question</span><input name="question" maxLength={160} className="field" placeholder="Optional" /></label>
                <label><span className="label">Button</span><input name="button" maxLength={30} className="field" placeholder="Send" /></label>
                <label><span className="label">Picture</span><select name="assetId" className="field"><option value="">None</option>{pictures.map((p, i) => <option key={p.id} value={p.id}>{p.description?.slice(0, 60) || `Picture ${i + 1}`}</option>)}</select></label>
              </div>
            </ActForm>
          </Reveal>
        </div>
        <ul>
          {forms.map((f) => (
            <li key={f.id} className="flex flex-wrap items-center justify-between gap-4 border-t border-ink/10 py-4">
              <div className="min-w-0"><p className="text-lg font-medium">{f.title}</p><p className="quiet num break-all text-[0.9375rem]">{origin}/f/{f.slug}</p><p className="quiet num text-[0.9375rem]">{f.views} {f.views === 1 ? "visit" : "visits"}, {f._count.leads} {f._count.leads === 1 ? "lead" : "leads"}{f.views > 0 && `, ${Math.round((f._count.leads / f.views) * 100)}%`}{!f.isLive && ". Closed"}</p></div>
              <div className="flex flex-wrap gap-2"><Copy text={`${origin}/f/${f.slug}`}>Copy link</Copy><Link className="btn btn-line" href={`/f/${f.slug}`} target="_blank">Open</Link><a className="btn btn-line" href={`/api/qr?text=${encodeURIComponent(`${origin}/f/${f.slug}`)}`}>QR code</a><ActButton run={setFormLive.bind(null, f.id, !f.isLive)}>{f.isLive ? "Close" : "Reopen"}</ActButton></div>
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}
