import { ActButton, ActForm } from "@/components/app/act";
import { Empty, PageHead, Section } from "@/components/app/kit";
import { applyVcmoAdjustment, deleteMetric, refreshVcmoBrief, saveMetric } from "@/lib/actions";
import { getWorkspace } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { addDays, dayKey, getTimeZone, showDay, zoned } from "@/lib/time";
import type { VcmoBrief } from "@/lib/types";
import { DayBars } from "./day-bars";

export default async function ResultsPage() {
  const w = await getWorkspace();
  const tz = await getTimeZone();
  const today = dayKey(new Date(), tz);
  const days = Array.from({ length: 30 }, (_, i) => addDays(today, i - 29));
  const since = zoned(days[0], "00:00", tz);
  const mine = { workspaceId: w.id };
  const [clicks, leads, metrics, posted] = await Promise.all([
    prisma.linkClick.findMany({ where: { link: mine, createdAt: { gte: since } }, select: { createdAt: true, link: { select: { source: true } } } }),
    prisma.lead.findMany({ where: { ...mine, createdAt: { gte: since } }, select: { createdAt: true, stage: true, value: true, source: true, link: { select: { source: true } } } }),
    prisma.metricEntry.findMany({ where: { ...mine, date: { gte: new Date(`${days[0]}T00:00:00Z`) } }, orderBy: { date: "desc" } }),
    prisma.post.count({ where: { ...mine, status: "PUBLISHED", publishedAt: { gte: since } } }),
  ]);
  const perDay = (rows: { createdAt: Date }[]) => { const m = new Map<string, number>(); for (const r of rows) m.set(dayKey(r.createdAt, tz), (m.get(dayKey(r.createdAt, tz)) ?? 0) + 1); return days.map((d) => ({ day: d, label: showDay(new Date(`${d}T12:00:00Z`), "UTC"), n: m.get(d) ?? 0 })); };
  const won = leads.filter((l) => l.stage === "WON");
  const revenue = won.reduce((s, l) => s + (l.value ?? 0), 0);
  const spend = metrics.reduce((s, m) => s + (m.spend ?? 0), 0);
  const clean = (s: string) => s.trim().toLowerCase();
  const channels = new Map<string, { clicks: number; leads: number; won: number; reach: number; spend: number }>();
  const row = (k: string) => { const key = clean(k); if (!channels.has(key)) channels.set(key, { clicks: 0, leads: 0, won: 0, reach: 0, spend: 0 }); return channels.get(key)!; };
  for (const c of clicks) row(c.link.source).clicks++;
  for (const l of leads) { const r = row(l.link?.source ?? l.source); r.leads++; if (l.stage === "WON") r.won++; }
  for (const m of metrics) { const r = row(m.channel); r.reach += m.reach ?? 0; r.spend += m.spend ?? 0; }
  const n = (x: number) => x.toLocaleString("en-IN");
  const vcmo = w.vcmoBrief as unknown as VcmoBrief | null;
  return (
    <div className="space-y-14">
      <PageHead
        title={leads.length ? `${leads.length} ${leads.length === 1 ? "lead" : "leads"} in 30 days` : "Results"}
        action={<ActButton className="btn btn-main" run={refreshVcmoBrief} busy="Analyzing workspace…">{vcmo ? "Refresh vCMO review" : "Run vCMO growth review"}</ActButton>}
      >
        Clicks and leads are counted for you. Run the vCMO review to turn live channel numbers, win/loss notes, and audit scores into next week&rsquo;s adjustments.
      </PageHead>

      {vcmo && (
        <Section title="vCMO growth diagnosis" aside={`Reviewed ${showDay(new Date(vcmo.generatedAt), tz)}`}>
          <div className="sheet p-6">
            <h2 className="font-display text-2xl font-medium tracking-[-0.02em]">{vcmo.headline}</h2>
            <p className="quiet mt-2 max-w-3xl leading-relaxed">{vcmo.verdict}</p>
            <div className="mt-6 grid gap-6 md:grid-cols-2">
              <div className="border-t border-ink/10 pt-3">
                <p className="font-medium text-[#15803d]">Working</p>
                <ul className="mt-2 space-y-1.5 text-[0.9375rem]">{vcmo.working.map((x) => <li key={x}>✓ {x}</li>)}</ul>
              </div>
              <div className="border-t border-ink/10 pt-3">
                <p className="font-medium text-[#b45309]">Leaking</p>
                <ul className="mt-2 space-y-1.5 text-[0.9375rem]">{vcmo.leaking.map((x) => <li key={x}>! {x}</li>)}</ul>
              </div>
            </div>
            {vcmo.adjustments.length > 0 && (
              <div className="mt-6 border-t border-ink/10 pt-4">
                <p className="mb-3 font-medium">Recommended adjustments</p>
                <ul className="divide-y divide-ink/10">
                  {vcmo.adjustments.map((adj) => (
                    <li key={adj.id} className="flex flex-wrap items-center justify-between gap-4 py-3">
                      <div className="max-w-2xl">
                        <p className="font-medium">{adj.title}</p>
                        <p className="quiet text-sm">{adj.rationale}</p>
                      </div>
                      {adj.appliedAt ? (
                        <span className="text-sm font-medium text-[#15803d]">✓ Applied</span>
                      ) : (
                        <ActButton className="btn btn-line" run={applyVcmoAdjustment.bind(null, adj.id)} busy="Applying…">Apply to workspace</ActButton>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </Section>
      )}
      <dl className="grid grid-cols-2 gap-x-8 gap-y-7 sm:grid-cols-3 xl:grid-cols-6">
        {([["Posts out", n(posted)], ["Link clicks", n(clicks.length)], ["Leads", n(leads.length)], ["Won", n(won.length)], ["Won value", n(revenue)], ["Cost per lead", spend && leads.length ? n(Math.round(spend / leads.length)) : "No spend yet"]] as const).map(([k, v]) => <div key={k}><dt className="quiet text-[0.9375rem]">{k}</dt><dd className={v.length > 9 ? "mt-2 text-lg" : "font-display text-4xl font-medium tracking-[-0.03em]"}>{v}</dd></div>)}
      </dl>
      <div className="grid gap-14 xl:grid-cols-2">
        <Section title="Clicks each day"><DayBars data={perDay(clicks)} unit="click" /></Section>
        <Section title="Leads each day"><DayBars data={perDay(leads)} unit="lead" /></Section>
      </div>
      <Section title="By channel">
        {channels.size ? <div className="overflow-x-auto"><table className="num w-full min-w-[38rem] text-left"><thead className="quiet text-sm"><tr><th className="pb-2 font-normal">Channel</th>{["Reach", "Clicks", "Leads", "Won", "Spend", "Cost per lead"].map((h) => <th key={h} className="pb-2 text-right font-normal">{h}</th>)}</tr></thead><tbody>{[...channels].sort((a, b) => b[1].leads - a[1].leads || b[1].clicks - a[1].clicks).map(([k, c]) => <tr key={k} className="border-t border-ink/10"><td className="py-2.5 font-medium first-letter:uppercase">{k}</td>{[c.reach, c.clicks, c.leads, c.won, c.spend].map((v, i) => <td key={i} className="py-2.5 text-right">{n(v)}</td>)}<td className="py-2.5 text-right">{c.spend && c.leads ? n(Math.round(c.spend / c.leads)) : "–"}</td></tr>)}</tbody></table></div> : <Empty>Nothing to compare yet. Use a tracked link in your next post.</Empty>}
      </Section>
      <Section title="Log numbers">
        <ActForm action={saveMetric} submit="Save numbers" main={false} className="max-w-4xl">
          <div className="grid gap-3 sm:grid-cols-5">
            <label><span className="label">Date</span><input type="date" name="date" required defaultValue={today} className="field" /></label>
            <label><span className="label">Channel</span><input name="channel" required maxLength={40} className="field" placeholder="instagram" /></label>
            <label><span className="label">Reach</span><input name="reach" inputMode="numeric" className="field" /></label>
            <label><span className="label">Likes, replies</span><input name="engagements" inputMode="numeric" className="field" /></label>
            <label><span className="label">Spend</span><input name="spend" inputMode="numeric" className="field" /></label>
          </div>
        </ActForm>
        {metrics.length > 0 && <ul className="mt-6">{metrics.slice(0, 12).map((m) => <li key={m.id} className="num flex flex-wrap items-center justify-between gap-4 border-t border-ink/10 py-2.5"><span>{showDay(m.date, "UTC")}, {m.channel}: reach {m.reach ?? 0}, replies {m.engagements ?? 0}, spend {m.spend ?? 0}</span><ActButton className="btn btn-text text-[0.9375rem]" run={deleteMetric.bind(null, m.id)}>Remove</ActButton></li>)}</ul>}
      </Section>
    </div>
  );
}
