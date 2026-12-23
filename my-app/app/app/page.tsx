import Link from "next/link";
import { Creative } from "@/components/app/post-frame";
import { Dot, Empty, Section } from "@/components/app/kit";
import { TaskList } from "@/components/app/task-list";
import { getWorkspace } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import type { Finding } from "@/lib/site";
import { addDays, dayKey, getTimeZone, showDay, zoned } from "@/lib/time";
import { PLATFORM_LABEL, STATUS_LABEL, type Answers, type BrandStrategy, type GtmPlan, type VcmoBrief } from "@/lib/types";
import { toView } from "@/lib/view";

const NUMBERS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];
const say = (n: number, one: string, many = `${one}s`) => `${NUMBERS[n] ?? n} ${n === 1 ? one : many}`;

export default async function TodayPage() {
  const w = await getWorkspace();
  const tz = await getTimeZone();
  const now = new Date();
  const since = new Date(now.getTime() - 7 * 86_400_000);
  const start = zoned(dayKey(now, tz), "00:00", tz);
  const mine = { workspaceId: w.id };
  const campaign = await prisma.campaign.findFirst({ where: { ...mine, status: "active" }, orderBy: { startDate: "asc" } });
  const week = campaign ? Math.min(4, Math.max(1, Math.floor((now.getTime() - campaign.startDate.getTime()) / (7 * 86_400_000)) + 1)) : 1;

  const [upcoming, review, tasks, newLeads, followUps, clicks, weekLeads, posted, won, audit, late] = await Promise.all([
    prisma.post.findMany({ where: { ...mine, status: { notIn: ["PUBLISHED", "DRAFT"] }, scheduledFor: { gte: start } }, orderBy: { scheduledFor: "asc" }, take: 4 }),
    prisma.post.count({ where: { ...mine, status: "PENDING_REVIEW" } }),
    prisma.task.findMany({ where: { ...mine, week: { lte: week }, OR: [{ doneAt: null }, { doneAt: { gte: start } }] }, orderBy: [{ doneAt: { sort: "asc", nulls: "first" } }, { week: "asc" }, { createdAt: "asc" }], take: 6 }),
    prisma.lead.count({ where: { ...mine, stage: "NEW" } }),
    prisma.lead.findMany({ where: { ...mine, followUpAt: { lte: zoned(dayKey(now, tz), "23:59", tz) }, stage: { notIn: ["WON", "LOST"] } }, take: 5, orderBy: { followUpAt: "asc" } }),
    prisma.linkClick.count({ where: { link: mine, createdAt: { gte: since } } }),
    prisma.lead.count({ where: { ...mine, createdAt: { gte: since } } }),
    prisma.post.count({ where: { ...mine, status: "PUBLISHED", publishedAt: { gte: since } } }),
    prisma.lead.count({ where: { ...mine, stage: "WON" } }),
    prisma.siteAudit.findFirst({ where: mine, orderBy: { createdAt: "desc" } }),
    prisma.post.findMany({ where: { ...mine, status: { in: ["APPROVED", "SCHEDULED"] }, scheduledFor: { lt: now } }, orderBy: { scheduledFor: "asc" }, take: 5 }),
  ]);
  const wantsLeads = /enquir|lead/i.test((w.answers as unknown as Answers | null)?.goal ?? "");
  const allLeads = wantsLeads ? await prisma.lead.count({ where: mine }) : 0;
  const left = tasks.filter((t) => !t.doneAt).length;

  const title = late.length ? `${say(late.length, "post is", "posts are")} waiting to go out.`
    : newLeads ? `${say(newLeads, "new lead needs", "new leads need")} a reply.`
    : review ? `${say(review, "post needs", "posts need")} your yes.`
    : left ? `${say(left, "job")} left this week.`
    : "You are up to date.";
  const fix = (audit?.findings as unknown as Finding[] | undefined)?.find((f) => f.level === "fix");
  const tomorrow = addDays(dayKey(now, tz), 1);
  const dayName = (key: string, label: string) => (key === dayKey(now, tz) ? "Today" : key === tomorrow ? "Tomorrow" : label);
  const strategy = w.brandStrategy as unknown as BrandStrategy | null;
  const gtm = w.gtmPlan as unknown as GtmPlan | null;
  const vcmo = w.vcmoBrief as unknown as VcmoBrief | null;

  return (
    <div className="space-y-14">
      <header>
        <p className="quiet text-[1.0625rem]">{showDay(now, tz)}</p>
        <h1 className="mt-2 max-w-4xl font-display text-[clamp(2.5rem,5.5vw,5rem)] font-medium leading-[0.96] tracking-[-0.04em] text-balance">{title}</h1>
        <div className="mt-6 flex flex-wrap gap-2">
          {late.length > 0 && <Link className="btn btn-main" href={`/app/posts/${late[0].id}`}>Post it now</Link>}
          {newLeads > 0 && <Link className={late.length ? "btn btn-line" : "btn btn-main"} href="/app/leads">See new leads</Link>}
          {review > 0 && <Link className={late.length || newLeads ? "btn btn-line" : "btn btn-main"} href="/app/approvals">Review posts</Link>}
          {!strategy && <Link className="btn btn-line" href="/app/strategy">Build Brand Strategy</Link>}
          {!gtm && <Link className="btn btn-line" href="/app/gtm">Design 90-day GTM</Link>}
        </div>
      </header>

      {(strategy || gtm || vcmo) && (
        <section className="grid gap-4 border-y border-ink/15 py-5 md:grid-cols-3">
          <Link href="/app/strategy" className="group block">
            <p className="quiet text-xs uppercase tracking-wide">Brand Strategy</p>
            <p className="mt-1 font-medium leading-snug group-hover:text-brand">
              {strategy ? strategy.messaging.tagline : "Not built yet — synthesize positioning & ICPs →"}
            </p>
          </Link>
          <Link href="/app/gtm" className="group block">
            <p className="quiet text-xs uppercase tracking-wide">90-Day GTM</p>
            <p className="mt-1 font-medium leading-snug group-hover:text-brand">
              {gtm ? gtm.targetMetric : "Not built yet — design funnel & channel mix →"}
            </p>
          </Link>
          <Link href="/app/insights" className="group block">
            <p className="quiet text-xs uppercase tracking-wide">vCMO Pulse</p>
            <p className="mt-1 font-medium leading-snug group-hover:text-brand">
              {vcmo ? vcmo.headline : "Run weekly vCMO growth review →"}
            </p>
          </Link>
        </section>
      )}

      <Section title="Coming up" aside={<Link href="/app/calendar" className="underline underline-offset-4">Whole calendar</Link>}>
        {upcoming.length ? (
          <ul className="grid grid-cols-2 gap-x-5 gap-y-8 items-start xl:grid-cols-4">
            {upcoming.map((p) => {
              const v = toView(p, tz);
              return (
                <li key={v.id}>
                  <Link href={`/app/posts/${v.id}`} className="group block">
                    <Creative post={v} />
                    <p className="num mt-3 text-sm">{dayName(v.day, v.dayLabel)}, {v.timeLabel}</p>
                    <p className="mt-1 font-medium leading-snug group-hover:text-brand">{v.headline}</p>
                    <p className="quiet mt-1 flex items-center gap-2 text-sm"><Dot status={v.status} />{PLATFORM_LABEL[v.platform]}, {STATUS_LABEL[v.status].toLowerCase()}</p>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : <Empty>Nothing is planned. <Link href="/app/calendar" className="text-ink underline underline-offset-4">Add a post</Link>.</Empty>}
      </Section>

      <div className="grid gap-x-14 gap-y-14 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Section title={`Week ${week}`} aside={<Link href="/app/plan" className="underline underline-offset-4">Full plan</Link>}>
          {tasks.length ? <TaskList tasks={tasks.map((t) => ({ id: t.id, title: t.title, why: t.why, area: t.area, minutes: t.minutes, done: !!t.doneAt }))} /> : <Empty>No jobs for this week.</Empty>}
        </Section>
        <div className="space-y-14">
          <Section title="Last seven days">
            <dl className="grid grid-cols-2 gap-y-6">
              {([["Posts out", posted, "/app/calendar"], ["Link clicks", clicks, "/app/links"], ["New leads", weekLeads, "/app/leads"], [w.goalTarget ? `${wantsLeads ? "Enquiries" : "Won"} of ${w.goalTarget} wanted` : wantsLeads ? "Enquiries so far" : "Won so far", wantsLeads ? allLeads : won, "/app/leads"]] as const).map(([label, n, href]) => (
                <div key={label}><dt className="quiet text-[0.9375rem]"><Link href={href} className="hover:text-ink">{label}</Link></dt><dd className="num font-display text-4xl font-medium tracking-[-0.03em]">{n}</dd></div>
              ))}
            </dl>
          </Section>
          {followUps.length > 0 && <Section title="Follow up today"><ul>{followUps.map((l) => <li key={l.id} className="border-t border-ink/10 py-2.5 first:border-t-0"><Link href="/app/leads" className="font-medium hover:text-brand">{l.name}</Link>{l.company && <span className="quiet">, {l.company}</span>}</li>)}</ul></Section>}
          {fix && <Section title="Fix on your site"><p className="font-medium">{fix.title}</p><p className="quiet mt-1 leading-relaxed">{fix.detail} {fix.fix}</p><Link href="/app/audits" className="mt-3 inline-block underline underline-offset-4">Run a full audit</Link></Section>}
        </div>
      </div>
    </div>
  );
}
