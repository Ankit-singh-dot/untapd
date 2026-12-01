import { ActButton, ActForm } from "@/components/app/act";
import { Empty, PageHead } from "@/components/app/kit";
import { addCompetitor, removeCompetitor } from "@/lib/actions";
import { getWorkspace } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getTimeZone, showDay } from "@/lib/time";
import type { CompetitorRead } from "@/lib/types";

export default async function CompetitorsPage() {
  const w = await getWorkspace();
  const tz = await getTimeZone();
  const list = await prisma.competitor.findMany({ where: { workspaceId: w.id }, orderBy: { createdAt: "desc" } });
  return (
    <div>
      <PageHead title="Competitors">Add who you lose to. We read their site the way a buyer would and tell you what to say back.</PageHead>
      <ActForm action={addCompetitor} submit="Read their site" busy="Reading, about 15 seconds…" className="mb-12 max-w-2xl"><label><span className="label">Their website</span><input name="url" required className="field" placeholder="theircompany.com" /></label></ActForm>
      {list.length ? list.map((c) => {
        const r = c.read as unknown as CompetitorRead | null;
        return (
          <article key={c.id} className="border-t border-ink/15 py-8">
            <div className="flex flex-wrap items-baseline justify-between gap-4"><h2 className="font-display text-3xl font-medium tracking-[-0.03em]"><a href={c.url} target="_blank" rel="noreferrer" className="hover:text-brand">{c.name}</a></h2><p className="quiet flex items-center gap-4 text-[0.9375rem]">{c.checkedAt && `Read ${showDay(c.checkedAt, tz)}`}<ActButton className="btn btn-text text-[0.9375rem]" confirm={`Remove ${c.name}?`} run={removeCompetitor.bind(null, c.id)}>Remove</ActButton></p></div>
            {r && <div className="mt-5 grid gap-x-14 gap-y-8 xl:grid-cols-2">
              <div><h3 className="font-sans font-medium">Their promise</h3><p className="mt-1 text-xl leading-snug">{r.says}</p>{r.quote && <p className="mt-2 font-serif text-lg italic text-ink/70">&ldquo;{r.quote}&rdquo;</p>}<p className="quiet mt-3">Sells {r.sells.join(", ")}</p></div>
              <div className="bg-ink p-6 text-white"><h3 className="font-sans font-medium">What to do about it</h3><p className="mt-2 text-lg leading-relaxed">{r.answer}</p></div>
              <div><h3 className="font-sans font-medium">Where they convince more</h3><ul className="mt-2">{r.strengths.map((s) => <li key={s} className="border-t border-ink/10 py-2">{s}</li>)}</ul></div>
              <div><h3 className="font-sans font-medium">What they leave open for you</h3><ul className="mt-2">{r.gaps.map((s) => <li key={s} className="border-t border-ink/10 py-2">{s}</li>)}</ul></div>
            </div>}
          </article>
        );
      }) : <Empty>None yet. Two or three is enough.</Empty>}
    </div>
  );
}
