import Link from "next/link";
import { ActButton, ActForm } from "@/components/app/act";
import { Empty, PageHead, Section } from "@/components/app/kit";
import { deleteBranch, saveBranch } from "@/lib/actions";
import { getWorkspace } from "@/lib/auth";
import { buildBrandBrain } from "@/lib/brand-brain";
import { prisma } from "@/lib/prisma";
import { BrandForm, BrandProfileForm, PictureWall, Upload } from "./forms";

export default async function BrandPage() {
  const w = await getWorkspace();
  const [pictures, brain] = await Promise.all([
    prisma.mediaAsset.findMany({
      where: { brandKit: { workspaceId: w.id }, data: { not: null } },
      orderBy: [{ archived: "asc" }, { createdAt: "desc" }],
      select: { id: true, description: true, archived: true, foundOn: true, width: true, height: true },
    }),
    buildBrandBrain(w.id),
  ]);
  const k = w.brandKit;

  return (
    <div className="space-y-14">
      <PageHead
        title="Brand & branches"
        action={
          <>
            <Link href="/app/strategy" className="btn btn-line">Brand Strategy</Link>
            <Link href="/onboarding" className="btn btn-line">Read my site again</Link>
          </>
        }
      >
        Everything audited, strategized, written, or drawn starts here. Tailor your commercial model, handles, and physical branches to your exact business.
      </PageHead>

      <Section title="Brand identity">
        <BrandForm
          initial={{
            name: k?.businessName ?? w.name,
            oneLine: k?.elevatorPitch ?? "",
            audience: k?.targetAudience ?? "",
            website: w.websiteUrl ?? "",
            palette: k?.palette.length ? k.palette : [k?.primaryColor ?? "#042dd1"],
            font: k?.fonts[0] ?? "",
          }}
        />
      </Section>

      <Section title="Commercial context & social handles" aside="Powers tailored audits, Brand Strategy & GTM">
        <BrandProfileForm initial={brain.profile} />
      </Section>

      <section id="branches" className="scroll-mt-20 border-t border-ink/15 pt-5">
        <div className="mb-5 flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="head-2">Branches &amp; locations</h2>
          <Link href="/app/audits" className="quiet text-[0.9375rem] underline underline-offset-4 hover:text-ink">Run branch audit →</Link>
        </div>
        <p className="quiet mb-6 max-w-2xl leading-relaxed">
          For multi-branch retail, clinics, salons, restaurants, or regional offices. Add each outlet to audit its local SEO, NAP consistency, and customer ratings.
        </p>

        <ActForm action={saveBranch} submit="Add branch" main={false} className="mb-8 max-w-4xl">
          <div className="grid gap-3 sm:grid-cols-3">
            <label><span className="label">Branch name</span><input name="name" required className="field" placeholder="Indiranagar Flagship" /></label>
            <label><span className="label">City / Area</span><input name="city" required className="field" placeholder="Bengaluru" /></label>
            <label><span className="label">Phone</span><input name="phone" className="field" placeholder="+91 98..." /></label>
            <label><span className="label">Branch landing page URL</span><input name="pageUrl" className="field" placeholder="yourbrand.com/bengaluru" /></label>
            <label><span className="label">Google Business Profile URL</span><input name="gbpUrl" className="field" placeholder="maps.google.com/..." /></label>
            <div className="grid grid-cols-2 gap-2">
              <label><span className="label">Rating</span><input name="rating" inputMode="decimal" className="field" placeholder="4.6" /></label>
              <label><span className="label">Reviews</span><input name="reviewCount" inputMode="numeric" className="field" placeholder="140" /></label>
            </div>
            <label className="sm:col-span-3"><span className="label">Address</span><input name="address" className="field" placeholder="100 Feet Road, Indiranagar, Bengaluru" /></label>
            <label className="sm:col-span-3"><span className="label">Review themes / feedback notes</span><textarea name="reviewNotes" rows={2} className="field" placeholder="Optional: common praise or complaints from Google/Zomato/Practo reviews" /></label>
          </div>
        </ActForm>

        {brain.branches.length > 0 ? (
          <ul className="divide-y divide-ink/10 border-t border-ink/10">
            {brain.branches.map((b) => (
              <li key={b.id} className="flex flex-wrap items-baseline justify-between gap-4 py-4">
                <div>
                  <p className="font-medium text-lg">{b.name} <span className="quiet font-normal">· {b.city}</span></p>
                  <p className="quiet text-sm">
                    {[b.address, b.phone, b.rating ? `${b.rating}★ (${b.reviewCount ?? 0} reviews)` : "", b.pageUrl].filter(Boolean).join(" · ") || "Details pending"}
                  </p>
                </div>
                <div className="flex items-center gap-4 text-sm">
                  {b.score !== null && <span className="num font-medium">Audit {b.score}/100</span>}
                  <ActButton className="btn btn-text text-sm" confirm={`Remove ${b.name}?`} run={deleteBranch.bind(null, b.id)}>Remove</ActButton>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <Empty>No branches added yet. Leave empty if you only operate online without physical outlets.</Empty>
        )}
      </section>

      <Section title="Pictures" aside={`${pictures.filter((p) => !p.archived).length} in use`}>
        <Upload />
        {pictures.length ? <PictureWall pictures={pictures.map((p) => ({ id: p.id, shows: p.description ?? "", off: p.archived, from: p.foundOn }))} /> : <Empty>No pictures yet. Real photos of your work, people and place do best.</Empty>}
      </Section>
    </div>
  );
}
