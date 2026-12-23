/* eslint-disable @next/next/no-img-element -- report pictures are small data URLs the image optimiser cannot take */
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActButton, Copy } from "@/components/app/act";
import { PageHead, Section } from "@/components/app/kit";
import { applyReportFixesToTasks, applySocialSprintToCalendar, deleteReport } from "@/lib/actions";
import { getWorkspace } from "@/lib/auth";
import {
  STATUS_ORDER,
  scoreWord,
  type AnyReport,
  type BrandReport,
  type BranchReport,
  type Check,
  type SeoReport,
  type Section as AuditSection,
  type SocialReport,
} from "@/lib/audit/types";
import { prisma } from "@/lib/prisma";
import { getTimeZone, showDay } from "@/lib/time";
import { cn } from "@/lib/utils";
import { PostPicker, Rework } from "./parts";

export const maxDuration = 120;

const TONE = { pass: "text-[#15803d]", warn: "text-[#b45309]", fail: "text-[#b91c1c]", info: "quiet" } as const;
const MARK = { pass: "✓", warn: "!", fail: "✕", info: "i" } as const;
const WORD = { pass: "Passed", warn: "Improve", fail: "Fix", info: "Note" } as const;
const BAR = (n: number) => (n >= 85 ? "bg-[#15803d]" : n >= 70 ? "bg-brand" : n >= 50 ? "bg-[#d97706]" : "bg-[#b91c1c]");
const scored = (s: AuditSection) => s.checks.some((c) => c.status !== "info");

function reportTitle(r: AnyReport) {
  if (r.kind === "seo") return `SEO & AEO audit: ${r.host}`;
  if (r.kind === "brand") return `Brand audit: ${r.identity.name}`;
  if (r.kind === "social") return `Social audit: ${r.brandName}`;
  return `Branch audit: ${r.brandName}`;
}

export default async function ReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const w = await getWorkspace();
  const row = await prisma.report.findFirst({ where: { id, workspaceId: w.id } });
  if (!row) notFound();
  const tz = await getTimeZone();
  const r = row.data as unknown as AnyReport;
  const kit = await prisma.brandKit.findUnique({ where: { workspaceId: w.id }, select: { businessName: true } });

  return (
    <div className="space-y-14">
      <div>
        <Link href="/app/audits" className="quiet text-[0.9375rem] hover:text-ink">← Audits</Link>
        <PageHead
          title={reportTitle(r)}
          action={<>
            <a href={`/app/audits/${row.id}/pdf`} className="btn btn-main">Download PDF</a>
            {r.topFixes.length > 0 && (
              <ActButton run={applyReportFixesToTasks.bind(null, row.id)} busy="Adding tasks…">Add top fixes to tasks</ActButton>
            )}
            <ActButton run={deleteReport.bind(null, row.id)} confirm="Delete this report?">Delete</ActButton>
          </>}
        >
          {row.target}, checked {showDay(row.createdAt, tz)}.
        </PageHead>
      </div>

      <div className="grid items-start gap-10 lg:grid-cols-[auto_minmax(0,1fr)]">
        <div className="flex items-baseline gap-3">
          <span className="num font-[family-name:var(--font-bricolage)] text-7xl font-medium leading-none tracking-tight">{r.score}</span>
          <span className="quiet text-lg">/100<br /><span className="text-ink">{scoreWord(r.score)}</span></span>
        </div>
        <div>
          <p className="max-w-3xl text-lg leading-relaxed">{r.summary}</p>
          <ul className="mt-6 grid gap-x-8 gap-y-3 sm:grid-cols-2">
            {r.sections.map((s) => (
              <li key={s.id}>
                <a href={`#${s.id}`} className="flex items-baseline justify-between gap-3 text-[0.9375rem] hover:text-brand"><span>{s.title}</span><span className="num quiet">{scored(s) ? s.score : "—"}</span></a>
                <div className="mt-1 h-1.5 bg-ink/10"><div className={cn("h-full", scored(s) ? BAR(s.score) : "")} style={{ width: `${scored(s) ? s.score : 0}%` }} /></div>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {r.topFixes.length > 0 && (
        <Section title="Fix these first">
          <ol className="space-y-0">
            {r.topFixes.map((f, i) => (
              <li key={i} className="grid gap-x-8 gap-y-2 border-t border-ink/10 py-5 first:border-t-0 first:pt-0 lg:grid-cols-[2.5rem_minmax(0,1fr)_minmax(0,1.2fr)]">
                <span className="num quiet text-lg">{String(i + 1).padStart(2, "0")}</span>
                <div><p className="text-lg font-medium leading-snug">{f.title}</p><p className="quiet mt-1 text-[0.9375rem]">{f.section}{f.impact === "high" ? " · High impact" : ""}</p></div>
                <div className="leading-relaxed"><p className="quiet">{f.why}</p><p className="mt-1">{f.how}</p></div>
              </li>
            ))}
          </ol>
        </Section>
      )}

      {r.kind === "seo" && <SeoExtras r={r} />}
      {r.kind === "brand" && <BrandExtras r={r} reportId={row.id} />}
      {r.kind === "social" && <SocialExtras r={r} reportId={row.id} />}
      {r.kind === "branch" && <BranchExtras r={r} />}

      <Section title="Every check">
        <div className="space-y-3">
          {r.sections.map((s) => <Checks key={s.id} s={s} />)}
        </div>
      </Section>

      <Section title="Let's rework your brand" className="bg-ink/[0.03] px-6 pb-8 sm:px-8">
        <p className="mb-6 max-w-2xl leading-relaxed">Want the Untapd team to fix this for you? We will take this report, rebuild what holds you back, and run the plan with you. Tell us how to reach you.</p>
        <Rework reportId={row.id} done={!!r.contactedAt} name={kit?.businessName ?? ""} />
      </Section>
    </div>
  );
}

function Checks({ s }: { s: AuditSection }) {
  const list = [...s.checks].sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status]);
  const open = list.filter((c) => c.status === "fail" || c.status === "warn").length;
  return (
    <details id={s.id} className="group scroll-mt-24 border-t border-ink/15" open={open > 0}>
      <summary className="flex cursor-pointer list-none items-baseline justify-between gap-4 py-4">
        <span className="head-2">{s.title}</span>
        <span className="num quiet text-[0.9375rem]">{scored(s) ? `${s.score}/100` : "Not scored"}{open ? ` · ${open} to improve` : ""} <span aria-hidden className="inline-block transition-transform group-open:rotate-180">⌄</span></span>
      </summary>
      <p className="quiet -mt-1 mb-4 max-w-3xl text-[0.9375rem]">{s.about}</p>
      <ul className="mb-6">{list.map((c) => <CheckRow key={c.id} c={c} />)}</ul>
    </details>
  );
}

function CheckRow({ c }: { c: Check }) {
  return (
    <li className="grid gap-x-8 gap-y-1 border-t border-ink/10 py-3.5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
      <div className="flex gap-3">
        <span aria-label={WORD[c.status]} className={cn("mt-0.5 w-4 shrink-0 text-center font-medium", TONE[c.status])}>{MARK[c.status]}</span>
        <div><p className="font-medium leading-snug">{c.title}</p>{c.value && <p className="num quiet mt-0.5 break-words text-[0.9375rem]">{c.value}</p>}</div>
      </div>
      <div className="pl-7 text-[0.9375rem] leading-relaxed lg:pl-0">
        <p className="quiet">{c.detail}</p>
        {c.fix && c.status !== "pass" && <p className="mt-1">{c.fix}</p>}
        {c.pages && c.pages.length > 0 && <p className="quiet mt-1 break-words text-sm">{c.pages.slice(0, 8).map((p) => (p === "/" ? "Home" : p)).join(", ")}</p>}
      </div>
    </li>
  );
}

const Stat = ({ label, value, note }: { label: string; value: string; note?: string }) => (
  <div className="border-t border-ink/15 pt-3"><p className="quiet text-sm">{label}</p><p className="num mt-1 font-[family-name:var(--font-bricolage)] text-3xl font-medium tracking-tight">{value}</p>{note && <p className="quiet mt-1 text-sm">{note}</p>}</div>
);

function SeoExtras({ r }: { r: SeoReport }) {
  const s = r.speed;
  const ms = (v?: number) => (v === undefined ? "—" : `${(v / 1000).toFixed(1)} s`);
  return (
    <>
      <Section title="Speed on a phone" aside="Google PageSpeed">
        {s ? (
          <div className="grid grid-cols-2 gap-6 sm:grid-cols-4">
            <Stat label="Speed score" value={s.performance === undefined ? "—" : String(s.performance)} note="90+ is good" />
            <Stat label="Main content shows" value={ms(s.lcp)} note="Under 2.5 s is good" />
            <Stat label="Layout shift" value={s.cls === undefined ? "—" : s.cls.toFixed(2)} note="Under 0.1 is good" />
            <Stat label="Google SEO score" value={s.seo === undefined ? "—" : String(s.seo)} />
          </div>
        ) : <p className="quiet">Google&rsquo;s speed test did not answer during this audit. Run it again to include speed.</p>}
      </Section>

      <Section title="Keywords" aside={r.keywords.ideas.length ? `${r.keywords.ideas.length} ideas` : undefined}>
        {r.keywords.phrases.length > 0 && (
          <div className="mb-8">
            <p className="quiet mb-3 text-[0.9375rem]">What your pages talk about most</p>
            <ul className="flex flex-wrap gap-2">{r.keywords.phrases.slice(0, 16).map((p) => <li key={p.phrase} className="border border-ink/15 px-2.5 py-1 text-[0.9375rem]">{p.phrase} <span className="num quiet">{p.count}</span></li>)}</ul>
          </div>
        )}
        {r.keywords.ideas.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[44rem] text-left text-[0.9375rem]">
              <thead className="quiet"><tr><th className="pb-2 font-normal">Search people make</th><th className="pb-2 font-normal">Looking to</th><th className="pb-2 font-normal">Page</th><th className="pb-2 font-normal">What to change</th></tr></thead>
              <tbody>{r.keywords.ideas.map((k) => (
                <tr key={k.keyword} className="border-t border-ink/10 align-top">
                  <td className="py-2.5 pr-5 font-medium">{k.keyword}{!k.covered && <span className="ml-2 text-sm text-[#b45309]">gap</span>}</td>
                  <td className="quiet py-2.5 pr-5">{k.intent}</td>
                  <td className="py-2.5 pr-5">{k.where}</td>
                  <td className="py-2.5">{k.suggestion}</td>
                </tr>
              ))}</tbody>
            </table>
            <p className="quiet mt-3 text-sm">Ideas from your own pages. Search volumes need a paid tool, so none are guessed.</p>
          </div>
        ) : <p className="quiet">Keyword ideas were not ready this time.</p>}
      </Section>

      <Section title="AI assistants" aside="Who can read your site">
        <ul className="grid gap-x-8 sm:grid-cols-2 lg:grid-cols-3">
          {r.robots.aiBots.map((b) => <li key={b.bot} className="flex justify-between gap-3 border-t border-ink/10 py-2.5 text-[0.9375rem]"><span>{b.owner} <span className="quiet">({b.bot})</span></span><span className={b.allowed ? "text-[#15803d]" : "text-[#b91c1c]"}>{b.allowed ? "Allowed" : "Blocked"}</span></li>)}
        </ul>
      </Section>

      <Section title="Pages read" aside={r.pages.length}>
        <div className="overflow-x-auto"><table className="num w-full min-w-[44rem] text-left text-[0.9375rem]"><thead className="quiet"><tr><th className="pb-2 font-normal">Page</th><th className="pb-2 font-normal">Title</th><th className="pb-2 text-right font-normal">Words</th><th className="pb-2 text-right font-normal">Size</th><th className="pb-2 text-right font-normal">Answered in</th></tr></thead><tbody>{r.pages.map((p) => <tr key={p.url} className="border-t border-ink/10 align-top"><td className="py-2.5 pr-6 font-medium">{p.path}</td><td className="py-2.5 pr-6">{p.title || <span className="text-[#b91c1c]">No title</span>}</td><td className="py-2.5 text-right">{p.words.toLocaleString()}</td><td className="py-2.5 text-right">{p.kb} KB</td><td className="py-2.5 text-right">{(p.ms / 1000).toFixed(1)} s</td></tr>)}</tbody></table></div>
      </Section>
    </>
  );
}

function BrandExtras({ r, reportId }: { r: BrandReport; reportId: string }) {
  const { identity: id, reading, social: ig, strategy, competitive } = r;
  const fonts = id.fonts.filter((f) => /^[\w\s]+$/.test(f));
  return (
    <>
      {fonts.length > 0 && <link rel="stylesheet" href={`https://fonts.googleapis.com/css2?${fonts.map((f) => `family=${encodeURIComponent(f)}`).join("&")}&display=swap`} precedence="default" />}
      <Section title="Your brand identity" aside="Found on your website">
        <div className="grid gap-10 lg:grid-cols-[14rem_minmax(0,1fr)]">
          <div className="grid aspect-square place-items-center border border-ink/10 bg-white p-6">{id.logo ? <img src={id.logo} alt={`${id.name} logo`} className="max-h-full max-w-full object-contain" /> : <span className="quiet">No logo found</span>}</div>
          <div className="space-y-8">
            <div><p className="quiet mb-3 text-[0.9375rem]">Colours</p><ul className="flex flex-wrap gap-3">{id.colours.map((c) => <li key={c}><span className="block h-14 w-20 border border-ink/10" style={{ background: c }} /><span className="num quiet mt-1 block text-sm">{c}</span></li>)}</ul></div>
            <div><p className="quiet mb-3 text-[0.9375rem]">Type</p>{fonts.length ? <ul className="space-y-2">{fonts.map((f, i) => <li key={f} style={{ fontFamily: `'${f}', sans-serif` }} className={i === 0 ? "text-3xl" : "text-xl"}>{f} <span className="quiet text-base">Aa Bb 123</span></li>)}</ul> : <p>System fonts</p>}</div>
          </div>
        </div>
        {id.pictures.length > 0 && <ul className="mt-10 grid grid-cols-3 gap-2 sm:grid-cols-6">{id.pictures.map((p, i) => <li key={i}><img src={p} alt="" className="aspect-square w-full object-cover" /></li>)}</ul>}
        {id.proof.length > 0 && (
          <div className="mt-10"><p className="quiet mb-3 text-[0.9375rem]">Proof in numbers</p>
            <ul className="grid gap-x-8 sm:grid-cols-2">{id.proof.slice(0, 6).map((p, i) => <li key={i} className="border-t border-ink/10 py-3"><span className="num font-[family-name:var(--font-bricolage)] text-2xl font-medium">{p.figure}</span><p className="quiet mt-1 text-[0.9375rem]">{p.context}</p></li>)}</ul>
          </div>
        )}
      </Section>

      <Section title="How your brand reads" aside={`Clarity ${reading.clarity}/10`}>
        <dl className="grid gap-x-10 gap-y-6 lg:grid-cols-3">
          <div><dt className="quiet text-sm">The promise</dt><dd className="mt-1 text-lg leading-snug">{reading.promise || "Unclear"}</dd></div>
          <div><dt className="quiet text-sm">Who it is for</dt><dd className="mt-1 text-lg leading-snug">{reading.audience || "Unclear"}</dd></div>
          <div><dt className="quiet text-sm">Tone</dt><dd className="mt-1 text-lg leading-snug">{reading.tone || "—"}</dd></div>
        </dl>
        <div className="mt-8 grid gap-x-10 gap-y-6 sm:grid-cols-2">
          <div><p className="font-medium">Working</p><ul className="mt-2 space-y-1.5">{reading.strengths.map((s) => <li key={s} className="leading-relaxed"><span className="text-[#15803d]" aria-hidden>✓ </span>{s}</li>)}</ul></div>
          <div><p className="font-medium">Missing</p><ul className="mt-2 space-y-1.5">{reading.gaps.map((s) => <li key={s} className="leading-relaxed"><span className="text-[#b45309]" aria-hidden>! </span>{s}</li>)}</ul></div>
        </div>
      </Section>

      {competitive && (
        <Section title="Trust & competitive differentiation" aside={`Differentiation ${competitive.differentiationScore}/10`}>
          <p className="max-w-3xl text-lg leading-relaxed">{competitive.vsCompetitors}</p>
          <div className="mt-8 grid gap-8 md:grid-cols-3">
            <div className="border-t border-ink/15 pt-3">
              <p className="font-medium">Trust signals present</p>
              <ul className="mt-2 space-y-1.5 text-[0.9375rem]">{competitive.trustSignals.length ? competitive.trustSignals.map((t) => <li key={t}><span className="text-[#15803d]">✓ </span>{t}</li>) : <li className="quiet">None spotted</li>}</ul>
            </div>
            <div className="border-t border-ink/15 pt-3">
              <p className="font-medium">Missing trust signals</p>
              <ul className="mt-2 space-y-1.5 text-[0.9375rem]">{competitive.missingTrust.length ? competitive.missingTrust.map((t) => <li key={t}><span className="text-[#b45309]">! </span>{t}</li>) : <li className="quiet">Good coverage</li>}</ul>
            </div>
            <div className="border-t border-ink/15 pt-3">
              <p className="font-medium">Unanswered buyer objections</p>
              <ul className="mt-2 space-y-1.5 text-[0.9375rem]">{competitive.objectionGaps.length ? competitive.objectionGaps.map((t) => <li key={t}><span className="text-[#b91c1c]">✕ </span>{t}</li>) : <li className="quiet">Well covered</li>}</ul>
            </div>
          </div>
          <p className="mt-6"><Link href="/app/strategy" className="underline underline-offset-4">Turn this into a full Brand Strategy</Link></p>
        </Section>
      )}

      {ig ? (
        <Section title={`Instagram @${ig.username}`} aside={<a href={`https://www.instagram.com/${ig.username}/`} target="_blank" rel="noreferrer" className="underline underline-offset-4">Open profile</a>}>
          <div className="grid grid-cols-2 gap-6 sm:grid-cols-4">
            <Stat label="Followers" value={ig.followers.toLocaleString("en-IN")} />
            <Stat label="Posts a week" value={String(ig.perWeek)} note="3+ is healthy" />
            <Stat label="Engagement" value={`${ig.engagement}%`} note={`${ig.avgLikes} likes, ${ig.avgComments} comments a post`} />
            <Stat label="Best time" value={ig.bestDay ? ig.bestDay.slice(0, 3) : "—"} note={ig.bestHour ? `around ${ig.bestHour}` : "Not enough posts yet"} />
          </div>
          <div className="mt-8 grid gap-10 lg:grid-cols-2">
            <div><p className="quiet mb-3 text-[0.9375rem]">What they post</p><ul className="space-y-2">{ig.mix.map((m) => <li key={m.type}><div className="flex justify-between text-[0.9375rem]"><span>{m.type}</span><span className="num quiet">{m.share}%</span></div><div className="mt-1 h-1.5 bg-ink/10"><div className="h-full bg-brand" style={{ width: `${m.share}%` }} /></div></li>)}</ul></div>
            <div>
              {reading.visual && <><p className="quiet mb-2 text-[0.9375rem]">The look</p><p className="leading-relaxed">{reading.visual}</p></>}
              {reading.audienceFromPosts && <p className="quiet mt-3 leading-relaxed">Speaks to: {reading.audienceFromPosts}</p>}
              {ig.colours.length > 0 && <ul className="mt-4 flex flex-wrap gap-1.5" aria-label="Main colours in recent posts">{ig.colours.map((c, i) => <li key={i} className="size-7 border border-ink/10" style={{ background: c }} title={c} />)}</ul>}
              {ig.hashtags.length > 0 && <p className="quiet mt-4 text-[0.9375rem]">{ig.hashtags.slice(0, 10).map((h) => h.tag).join("  ")}</p>}
            </div>
          </div>
          {ig.recent.length > 0 && <div className="mt-10"><p className="quiet mb-3 text-[0.9375rem]">Recent posts. Choose any to use them in your creatives.</p><PostPicker reportId={reportId} posts={ig.recent} /></div>}
        </Section>
      ) : (
        r.socialNote && <Section title="Instagram"><p className="quiet leading-relaxed">{r.socialNote}</p></Section>
      )}

      {strategy && (
        <Section title="Quick-start strategy" aside="Build full version in Brand Strategy">
          {strategy.positioning && <p className="max-w-3xl font-[family-name:var(--font-bricolage)] text-2xl leading-snug tracking-tight">{strategy.positioning}</p>}
          {strategy.pillars.length > 0 && (
            <div className="mt-10 grid gap-8 lg:grid-cols-3">
              {strategy.pillars.map((p) => <div key={p.name} className="border-t border-ink/15 pt-4"><p className="text-lg font-medium">{p.name}</p><p className="quiet mt-1 text-[0.9375rem] leading-relaxed">{p.why}</p><ul className="mt-3 space-y-1.5 text-[0.9375rem]">{p.ideas.map((x) => <li key={x}>→ {x}</li>)}</ul></div>)}
            </div>
          )}
          <div className="mt-8 flex flex-wrap gap-6">
            <Link href="/app/strategy" className="underline underline-offset-4">Open full Brand Strategy studio</Link>
            <Link href="/app/gtm" className="underline underline-offset-4">Build 90-day GTM plan</Link>
          </div>
        </Section>
      )}
    </>
  );
}

function SocialExtras({ r, reportId }: { r: SocialReport; reportId: string }) {
  return (
    <>
      {r.channelScorecard && r.channelScorecard.length > 0 && (
        <Section title="Channel-by-channel scorecard">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[44rem] text-left text-[0.9375rem]">
              <thead className="quiet">
                <tr>
                  <th className="pb-2 font-normal">Channel</th>
                  <th className="pb-2 font-normal">Score</th>
                  <th className="pb-2 font-normal">What works</th>
                  <th className="pb-2 font-normal">Biggest leak</th>
                </tr>
              </thead>
              <tbody>
                {r.channelScorecard.map((c) => (
                  <tr key={c.channel} className="border-t border-ink/10 align-top">
                    <td className="py-3 pr-4 font-medium">{c.channel}</td>
                    <td className="num py-3 pr-4 font-medium">{c.scoreOutOf10}/10</td>
                    <td className="py-3 pr-4">{c.whatWorks}</td>
                    <td className="py-3 text-[#b45309]">{c.biggestLeak}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      )}

      {r.paidAdsSummary && (
        <Section title="Meta paid ads (Last 30 days)">
          <div className="grid grid-cols-2 gap-6 sm:grid-cols-4">
            <Stat label="Ad spend" value={`${r.paidAdsSummary.currency} ${r.paidAdsSummary.spend.toLocaleString("en-IN")}`} note={`${r.paidAdsSummary.activeCampaigns} active campaigns`} />
            <Stat label="Clicks" value={r.paidAdsSummary.clicks.toLocaleString("en-IN")} note={`${r.paidAdsSummary.impressions.toLocaleString("en-IN")} impressions`} />
            <Stat label="CTR" value={`${r.paidAdsSummary.ctr}%`} />
            <Stat label="CPC" value={`${r.paidAdsSummary.currency} ${r.paidAdsSummary.cpc}`} />
          </div>
          <p className="quiet mt-4 leading-relaxed">{r.paidAdsSummary.verdict}</p>
        </Section>
      )}

      {r.postAutopsy && (
        <Section title="Real post autopsy & visual grid" aside={`${r.postAutopsy.totalAnalyzed} posts analyzed`}>
          <div className="grid gap-6 md:grid-cols-2">
            <div className="sheet p-5">
              <p className="quiet text-xs uppercase tracking-wide">Content mix vs 70 / 20 / 10</p>
              <p className="mt-2 leading-relaxed">{r.postAutopsy.mixSummary}</p>
              {r.postAutopsy.visualGridVerdict && (
                <>
                  <p className="quiet mt-4 text-xs uppercase tracking-wide">Visual grid &amp; templates</p>
                  <p className="mt-1 text-[0.9375rem] leading-relaxed">{r.postAutopsy.visualGridVerdict}</p>
                </>
              )}
            </div>
            <div className="space-y-4">
              <div className="sheet p-5">
                <p className="text-xs font-medium uppercase tracking-wide text-[#15803d]">Why top posts won</p>
                <p className="mt-1.5 text-[0.9375rem] leading-relaxed">{r.postAutopsy.bestPostLesson}</p>
              </div>
              <div className="sheet p-5">
                <p className="text-xs font-medium uppercase tracking-wide text-[#b91c1c]">Why weak posts flopped</p>
                <p className="mt-1.5 text-[0.9375rem] leading-relaxed">{r.postAutopsy.worstPostLesson}</p>
              </div>
            </div>
          </div>
        </Section>
      )}

      <Section title="Channels audited" aside={`${r.platforms.length} channels`}>
        <div className="grid gap-6 md:grid-cols-2">
          {r.platforms.map((p) => (
            <div key={`${p.platform}-${p.handle}`} className="sheet p-5">
              <div className="flex items-baseline justify-between gap-4">
                <p className="font-display text-xl font-medium">{p.platform}</p>
                <span className="quiet text-sm">{p.handle}</span>
              </div>
              <div className="num mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm">
                {p.followers !== undefined && <span>{p.followers.toLocaleString("en-IN")} followers</span>}
                {p.postsPerWeek !== undefined && <span>{p.postsPerWeek}/week</span>}
                {p.engagementRate !== undefined && <span>{p.engagementRate}% engagement</span>}
              </div>
              {p.bio && <p className="quiet mt-3 text-[0.9375rem] leading-relaxed">{p.bio}</p>}
              {p.notes && <p className="quiet mt-2 text-xs">{p.notes}</p>}
              {p.topPosts && p.topPosts.length > 0 && (
                <div className="mt-4 border-t border-ink/10 pt-3">
                  <p className="text-xs font-medium uppercase tracking-wide text-[#15803d]">Top posts</p>
                  <ul className="mt-1.5 space-y-2 text-sm">
                    {p.topPosts.slice(0, 3).map((tp, idx) => (
                      <li key={idx} className="leading-snug">
                        <span className="line-clamp-2">&ldquo;{tp.caption}&rdquo;</span>
                        <span className="num quiet block text-xs">
                          {tp.format} · {tp.likes} likes · {tp.comments} comments{tp.views ? ` · ${tp.views.toLocaleString("en-IN")} views` : ""}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {!p.topPosts?.length && p.recentHooks.length > 0 && (
                <div className="mt-3 border-t border-ink/10 pt-3">
                  <p className="text-xs font-medium uppercase tracking-wide quiet">Recent hooks</p>
                  <ul className="mt-1 space-y-1 text-sm">{p.recentHooks.slice(0, 4).map((h, i) => <li key={i} className="truncate">“{h}”</li>)}</ul>
                </div>
              )}
            </div>
          ))}
        </div>
      </Section>

      {r.consistencyGaps && r.consistencyGaps.length > 0 && (
        <Section title="Cross-channel consistency gaps">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[40rem] text-left text-[0.9375rem]">
              <thead className="quiet"><tr><th className="pb-2 font-normal">Claim / Fact</th><th className="pb-2 font-normal">Discrepancy</th><th className="pb-2 font-normal">Fix</th></tr></thead>
              <tbody>
                {r.consistencyGaps.map((g, i) => (
                  <tr key={i} className="border-t border-ink/10 align-top">
                    <td className="py-2.5 pr-4 font-medium">{g.claimOrFact}</td>
                    <td className="quiet py-2.5 pr-4">{g.discrepancy}</td>
                    <td className="py-2.5">{g.fix}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      )}

      <Section title="Content DNA & conversion funnel">
        <div className="grid gap-8 md:grid-cols-3">
          <div><p className="font-medium">Hook diagnosis</p><p className="quiet mt-1 leading-relaxed">{r.contentDna.hookVerdict}</p></div>
          <div><p className="font-medium">Format mix</p><p className="quiet mt-1 leading-relaxed">{r.contentDna.formatVerdict}</p></div>
          <div><p className="font-medium">Social-to-sale funnel</p><p className="quiet mt-1 leading-relaxed">{r.contentDna.funnelVerdict}</p></div>
        </div>
        {r.contentDna.missingPillars.length > 0 && (
          <div className="mt-8 border-t border-ink/10 pt-5">
            <p className="font-medium">Missing high-converting pillars to add</p>
            <ul className="mt-2 flex flex-wrap gap-2">
              {r.contentDna.missingPillars.map((p) => <li key={p} className="border border-brand/30 bg-brand/5 px-3 py-1 text-sm">{p}</li>)}
            </ul>
          </div>
        )}
        {r.contentDna.recommendedCadence.length > 0 && (
          <div className="mt-8 overflow-x-auto">
            <table className="w-full min-w-[38rem] text-left text-[0.9375rem]">
              <thead className="quiet"><tr><th className="pb-2 font-normal">Platform</th><th className="pb-2 font-normal">Role</th><th className="pb-2 font-normal">Frequency</th><th className="pb-2 font-normal">Best formats</th></tr></thead>
              <tbody>{r.contentDna.recommendedCadence.map((c) => <tr key={c.platform} className="border-t border-ink/10"><td className="py-2.5 pr-4 font-medium">{c.platform}</td><td className="py-2.5 pr-4">{c.role}</td><td className="py-2.5 pr-4">{c.frequency}</td><td className="quiet py-2.5">{c.bestFormats.join(", ")}</td></tr>)}</tbody>
            </table>
          </div>
        )}
      </Section>

      {r.competitorBenchmark && r.competitorBenchmark.length > 0 && (
        <Section title="Competitor social benchmark">
          <div className="grid gap-6 md:grid-cols-2">
            {r.competitorBenchmark.map((c) => (
              <div key={c.competitor} className="border-t border-ink/15 pt-4">
                <p className="text-lg font-medium">{c.competitor}</p>
                <p className="quiet mt-1 text-[0.9375rem]"><span className="text-ink font-medium">What they do well:</span> {c.whatTheyDoBetter}</p>
                <p className="mt-2 text-[0.9375rem] text-brand"><span className="font-medium">Gap you can own:</span> {c.gapYouCanOwn}</p>
              </div>
            ))}
          </div>
        </Section>
      )}

      {r.bioRewrites.length > 0 && (
        <Section title="Ready-to-paste bio rewrites">
          <div className="grid gap-6 md:grid-cols-2">
            {r.bioRewrites.map((b, i) => (
              <div key={i} className="sheet p-5">
                <div className="flex items-center justify-between gap-3">
                  <p className="font-medium">{b.platform}</p>
                  <Copy text={b.rewritten} className="btn btn-line text-sm">Copy bio</Copy>
                </div>
                {b.current && <p className="quiet mt-2 text-xs">Before: {b.current}</p>}
                <p className="mt-3 text-lg leading-snug">{b.rewritten}</p>
              </div>
            ))}
          </div>
        </Section>
      )}

      {r.sprint14Days.length > 0 && (
        <Section
          title="14-day social fix sprint"
          aside={<ActButton className="btn btn-main" run={applySocialSprintToCalendar.bind(null, reportId)} busy="Writing posts…">Draft sprint in Calendar</ActButton>}
        >
          <div className="overflow-x-auto">
            <table className="w-full min-w-[40rem] text-left text-[0.9375rem]">
              <thead className="quiet"><tr><th className="pb-2 font-normal">Day</th><th className="pb-2 font-normal">Platform</th><th className="pb-2 font-normal">Format</th><th className="pb-2 font-normal">Pillar</th><th className="pb-2 font-normal">Opening hook</th></tr></thead>
              <tbody>
                {r.sprint14Days.map((s, i) => (
                  <tr key={i} className="border-t border-ink/10 align-top">
                    <td className="num py-2.5 pr-4 font-medium">{s.day}</td>
                    <td className="py-2.5 pr-4">{s.platform}</td>
                    <td className="quiet py-2.5 pr-4">{s.format}</td>
                    <td className="quiet py-2.5 pr-4">{s.pillar}</td>
                    <td className="py-2.5">{s.hook}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      )}
    </>
  );
}

function BranchExtras({ r }: { r: BranchReport }) {
  return (
    <>
      <Section title="Branch scorecard" aside={`${r.branches.length} ${r.branches.length === 1 ? "location" : "locations"}`}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[48rem] text-left text-[0.9375rem]">
            <thead className="quiet">
              <tr>
                <th className="pb-2 font-normal">Branch</th>
                <th className="pb-2 font-normal">Score</th>
                <th className="pb-2 font-normal">NAP</th>
                <th className="pb-2 font-normal">Schema / CTA</th>
                <th className="pb-2 font-normal">Google rating</th>
                <th className="pb-2 font-normal">Biggest issue &amp; fix</th>
              </tr>
            </thead>
            <tbody>
              {r.branches.map((b, i) => (
                <tr key={i} className="border-t border-ink/10 align-top">
                  <td className="py-3 pr-4"><p className="font-medium">{b.name}</p><p className="quiet text-sm">{b.city}</p></td>
                  <td className="num py-3 pr-4 font-medium">{b.score}/100</td>
                  <td className={cn("py-3 pr-4 capitalize", TONE[b.napMatch === "unknown" ? "info" : b.napMatch])}>{b.napMatch}</td>
                  <td className="py-3 pr-4 text-sm">
                    <span className={b.hasLocalSchema ? "text-[#15803d]" : "text-[#b45309]"}>{b.hasLocalSchema ? "✓ Schema" : "! No schema"}</span>
                    {" · "}
                    <span className={b.hasLocalCta ? "text-[#15803d]" : "text-[#b91c1c]"}>{b.hasLocalCta ? "✓ CTA" : "✕ No CTA"}</span>
                  </td>
                  <td className="num py-3 pr-4">{b.rating ? `${b.rating} ★ (${b.reviewCount ?? 0})` : "—"}</td>
                  <td className="py-3">
                    <p className="font-medium">{b.topIssue}</p>
                    <p className="quiet text-sm">{b.quickFix}</p>
                    {b.reviewThemes && (b.reviewThemes.praise.length > 0 || b.reviewThemes.complaints.length > 0) && (
                      <p className="mt-1 text-xs">
                        {b.reviewThemes.praise.length > 0 && <span className="text-[#15803d]">Praise: {b.reviewThemes.praise.join(", ")}. </span>}
                        {b.reviewThemes.complaints.length > 0 && <span className="text-[#b91c1c]">Friction: {b.reviewThemes.complaints.join(", ")}.</span>}
                      </p>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      {r.consistencyNotes.length > 0 && (
        <Section title="Cross-branch consistency">
          <ul className="space-y-2">{r.consistencyNotes.map((n, i) => <li key={i} className="border-t border-ink/10 py-2.5 first:border-t-0">{n}</li>)}</ul>
        </Section>
      )}

      {r.localPlaybook.length > 0 && (
        <Section title="Local rollout playbook">
          <div className="grid gap-6 md:grid-cols-3">
            {r.localPlaybook.map((p, i) => (
              <div key={i} className="sheet p-5">
                <p className="quiet text-xs uppercase tracking-wide">{p.impact} impact</p>
                <p className="mt-1 font-medium">{p.title}</p>
                <p className="quiet mt-2 text-sm leading-relaxed">{p.action}</p>
              </div>
            ))}
          </div>
        </Section>
      )}
    </>
  );
}
