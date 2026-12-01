import { headers } from "next/headers";
import { ActButton, ActForm, Copy } from "@/components/app/act";
import { Empty, PageHead, Section } from "@/components/app/kit";
import { createLink, deleteLink } from "@/lib/actions";
import { getWorkspace } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export default async function LinksPage() {
  const w = await getWorkspace();
  const h = await headers();
  const origin = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ?? `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
  const [links, forms, campaigns] = await Promise.all([
    prisma.trackedLink.findMany({ where: { workspaceId: w.id }, orderBy: { createdAt: "desc" }, include: { _count: { select: { clicks: true, leads: true } } } }),
    prisma.leadForm.findMany({ where: { workspaceId: w.id, isLive: true }, select: { slug: true, title: true } }),
    prisma.campaign.findMany({ where: { workspaceId: w.id }, select: { id: true, title: true } }),
  ]);
  const most = Math.max(1, ...links.map((l) => l._count.clicks));
  return (
    <div className="space-y-14">
      <PageHead title="Links">A short link for each place you post. It counts real clicks, and tells you which post a lead came from.</PageHead>
      <ActForm action={createLink} submit="Make link" className="sheet max-w-4xl p-5 sm:p-6">
        <label className="block"><span className="label">Where should it go?</span><input name="url" required list="places" className="field" placeholder="yourcompany.com/offer" defaultValue="" /><datalist id="places">{w.websiteUrl && <option value={w.websiteUrl}>Home page</option>}{forms.map((f) => <option key={f.slug} value={`${origin}/f/${f.slug}`}>{f.title}</option>)}</datalist></label>
        <div className="grid gap-4 sm:grid-cols-4">
          <label><span className="label">Name</span><input name="label" required maxLength={80} className="field" placeholder="Instagram bio" /></label>
          <label><span className="label">Channel</span><input name="source" required maxLength={40} list="sources" className="field" placeholder="instagram" /><datalist id="sources">{["instagram", "linkedin", "facebook", "x", "newsletter", "google", "whatsapp", "qr-code", "partner"].map((s) => <option key={s} value={s} />)}</datalist></label>
          <label><span className="label">Type</span><select name="medium" className="field"><option value="social">Social post</option><option value="bio">Bio</option><option value="email">Email</option><option value="paid">Paid ad</option><option value="referral">Referral</option><option value="offline">Print or QR</option></select></label>
          <label><span className="label">Campaign</span><select name="campaign" className="field"><option value="">None</option>{campaigns.map((c) => <option key={c.id}>{c.title.slice(0, 60)}</option>)}</select></label>
        </div>
      </ActForm>
      <Section title="Your links">
        {links.length ? (
          <ul>{links.map((l) => (
            <li key={l.id} className="grid items-center gap-x-8 gap-y-3 border-t border-ink/10 py-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_auto]">
              <div className="min-w-0"><p className="text-lg font-medium">{l.label}</p><p className="quiet num truncate text-[0.9375rem]">{origin.replace(/^https?:\/\//, "")}/l/{l.code}</p></div>
              <div title={`${l._count.clicks} clicks`}><p className="num text-[0.9375rem]">{l._count.clicks} {l._count.clicks === 1 ? "click" : "clicks"}, {l._count.leads} {l._count.leads === 1 ? "lead" : "leads"}</p><div className="mt-1.5 h-2 rounded-r-[4px] bg-brand" style={{ width: `${(l._count.clicks / most) * 100}%` }} /></div>
              <div className="flex gap-2"><Copy text={`${origin}/l/${l.code}`}>Copy</Copy><a className="btn btn-line" href={`/api/qr?text=${encodeURIComponent(`${origin}/l/${l.code}`)}`}>QR code</a><ActButton confirm="Delete this link? It will stop working anywhere you have used it." run={deleteLink.bind(null, l.id)}>Delete</ActButton></div>
            </li>
          ))}</ul>
        ) : <Empty>No links yet. Start with one for your Instagram or LinkedIn bio.</Empty>}
      </Section>
    </div>
  );
}
