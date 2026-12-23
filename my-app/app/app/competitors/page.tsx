import Link from "next/link";
import { ActButton, ActForm } from "@/components/app/act";
import { Empty, PageHead, Section } from "@/components/app/kit";
import { addCompetitor, createCounterCampaign, generateBrandStrategy, removeCompetitor } from "@/lib/actions";
import { getWorkspace } from "@/lib/auth";
import { buildBrandBrain } from "@/lib/brand-brain";
import { prisma } from "@/lib/prisma";
import { getTimeZone, showDay } from "@/lib/time";
import type { CompetitorRead } from "@/lib/types";

export default async function CompetitorsPage() {
  const w = await getWorkspace();
  const tz = await getTimeZone();
  const [list, brain] = await Promise.all([
    prisma.competitor.findMany({ where: { workspaceId: w.id }, orderBy: { createdAt: "desc" } }),
    buildBrandBrain(w.id),
  ]);

  return (
    <div className="space-y-12">
      <PageHead
        title="Competitors"
        action={list.length > 0 ? <Link href="/app/strategy" className="btn btn-line">Use in Brand Strategy →</Link> : undefined}
      >
        Add who you lose deals to. We read their positioning, strengths, and blind spots, build a comparison matrix, and let you launch counter-campaigns in one click.
      </PageHead>

      <ActForm action={addCompetitor} submit="Read their site" busy="Reading, about 15 seconds…" className="max-w-2xl">
        <label><span className="label">Their website</span><input name="url" required className="field" placeholder="theircompany.com" /></label>
      </ActForm>

      {list.length > 0 && (
        <Section
          title="Competitive wedge matrix"
          aside={<ActButton className="btn btn-line" run={() => generateBrandStrategy("Update competitive wedges using all saved competitors.")} busy="Updating strategy…">Sync to Brand Strategy</ActButton>}
        >
          <div className="overflow-x-auto">
            <table className="w-full min-w-[46rem] text-left text-[0.9375rem]">
              <thead className="quiet">
                <tr>
                  <th className="pb-2 font-normal">Brand</th>
                  <th className="pb-2 font-normal">Core promise</th>
                  <th className="pb-2 font-normal">Strongest proof / edge</th>
                  <th className="pb-2 font-normal">Gap / white space</th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-t border-brand/30 bg-brand/[0.04] align-top">
                  <td className="py-3 pr-5 font-medium text-brand">{brain.name} (You)</td>
                  <td className="py-3 pr-5 font-medium">{brain.strategy?.positioning.statement || brain.brandKit?.elevatorPitch || brain.brief?.oneLine || "Set in Brand"}</td>
                  <td className="py-3 pr-5">{brain.profile.differentiator || brain.brief?.proof[0]?.claim || "Add proof in Brand"}</td>
                  <td className="quiet py-3">{brain.profile.bottleneck}</td>
                </tr>
                {list.map((c) => {
                  const r = c.read as unknown as CompetitorRead | null;
                  return (
                    <tr key={c.id} className="border-t border-ink/10 align-top">
                      <td className="py-3 pr-5 font-medium">{c.name}</td>
                      <td className="py-3 pr-5">{r?.says || "—"}</td>
                      <td className="quiet py-3 pr-5">{r?.strengths?.[0] || "—"}</td>
                      <td className="py-3">{r?.gaps?.[0] || "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Section>
      )}

      {list.length ? list.map((c) => {
        const r = c.read as unknown as CompetitorRead | null;
        return (
          <article key={c.id} className="border-t border-ink/15 py-8">
            <div className="flex flex-wrap items-baseline justify-between gap-4">
              <h2 className="font-display text-3xl font-medium tracking-[-0.03em]">
                <a href={c.url} target="_blank" rel="noreferrer" className="hover:text-brand">{c.name}</a>
              </h2>
              <div className="flex flex-wrap items-center gap-3 text-[0.9375rem]">
                {c.checkedAt && <span className="quiet">Read {showDay(c.checkedAt, tz)}</span>}
                <ActButton className="btn btn-line" run={createCounterCampaign.bind(null, c.id)} busy="Building campaign…">Launch counter-campaign</ActButton>
                <ActButton className="btn btn-text text-[0.9375rem]" confirm={`Remove ${c.name}?`} run={removeCompetitor.bind(null, c.id)}>Remove</ActButton>
              </div>
            </div>
            {r && (
              <div className="mt-5 grid gap-x-14 gap-y-8 xl:grid-cols-2">
                <div><h3 className="font-sans font-medium">Their promise</h3><p className="mt-1 text-xl leading-snug">{r.says}</p>{r.quote && <p className="mt-2 font-serif text-lg italic text-ink/70">&ldquo;{r.quote}&rdquo;</p>}<p className="quiet mt-3">Sells {r.sells.join(", ")}</p></div>
                <div className="bg-ink p-6 text-white"><h3 className="font-sans font-medium">What to do about it</h3><p className="mt-2 text-lg leading-relaxed">{r.answer}</p></div>
                <div><h3 className="font-sans font-medium">Where they convince more</h3><ul className="mt-2">{r.strengths.map((s) => <li key={s} className="border-t border-ink/10 py-2">{s}</li>)}</ul></div>
                <div><h3 className="font-sans font-medium">What they leave open for you</h3><ul className="mt-2">{r.gaps.map((s) => <li key={s} className="border-t border-ink/10 py-2">{s}</li>)}</ul></div>
              </div>
            )}
          </article>
        );
      }) : <Empty>None yet. Two or three is enough.</Empty>}
    </div>
  );
}
