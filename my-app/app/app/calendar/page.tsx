import Link from "next/link";
import { Reveal } from "@/components/app/act";
import { Dot, PageHead } from "@/components/app/kit";
import { NewPost } from "@/components/app/new-post";
import { Creative } from "@/components/app/post-frame";
import { getWorkspace } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { addDays, dayKey, getTimeZone, zoned } from "@/lib/time";
import { PLATFORM_LABEL, STATUS_LABEL } from "@/lib/types";
import { cn } from "@/lib/utils";
import { toView } from "@/lib/view";

const monthName = (m: string) => new Intl.DateTimeFormat("en", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${m}-01T00:00:00Z`));
const shift = (m: string, n: number) => { const d = new Date(`${m}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 7); };

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const w = await getWorkspace();
  const tz = await getTimeZone();
  const today = dayKey(new Date(), tz);
  const asked = (await searchParams).month;
  const month = asked && /^20\d{2}-(0[1-9]|1[0-2])$/.test(asked) ? asked : today.slice(0, 7);
  const first = `${month}-01`;
  const lead = (new Date(`${first}T00:00:00Z`).getUTCDay() + 6) % 7;
  const days = Array.from({ length: 42 }, (_, i) => addDays(first, i - lead));
  while (days.length > 28 && days[days.length - 7].slice(0, 7) !== month) days.splice(-7);

  const [rows, pictures, campaigns] = await Promise.all([
    prisma.post.findMany({ where: { workspaceId: w.id, scheduledFor: { gte: zoned(days[0], "00:00", tz), lt: zoned(addDays(days[days.length - 1], 1), "00:00", tz) } }, orderBy: { scheduledFor: "asc" } }),
    prisma.mediaAsset.findMany({ where: { brandKit: { workspaceId: w.id }, archived: false, data: { not: null } }, select: { id: true, description: true }, take: 30 }),
    prisma.campaign.findMany({ where: { workspaceId: w.id, status: "active" }, select: { id: true, title: true } }),
  ]);
  const posts = rows.map((p) => toView(p, tz));
  const inMonth = posts.filter((p) => p.day.startsWith(month));

  return (
    <div>
      <PageHead title={monthName(month)} action={<><Link className="btn btn-line" href={`?month=${shift(month, -1)}`}>Earlier</Link><Link className="btn btn-line" href="/app/calendar">This month</Link><Link className="btn btn-line" href={`?month=${shift(month, 1)}`}>Later</Link></>}>
        {inMonth.length ? `${inMonth.length} ${inMonth.length === 1 ? "post" : "posts"}, ${inMonth.filter((p) => p.status === "PUBLISHED").length} already out.` : "Nothing planned this month yet."}
      </PageHead>
      <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
        <Reveal label="New post" className="w-full max-w-4xl sm:w-auto sm:min-w-0 sm:flex-1"><NewPost day={month === today.slice(0, 7) ? addDays(today, 1) : first} pictures={pictures.map((p) => ({ id: p.id, shows: p.description ?? "" }))} campaigns={campaigns} /></Reveal>
        <p className="flex gap-5 py-2 text-[0.9375rem]"><a className="underline underline-offset-4" href="/api/export/calendar">Add to my phone calendar</a><a className="underline underline-offset-4" href="/api/export/posts">Spreadsheet</a></p>
      </div>

      <div className="hidden lg:block">
        <div className="quiet grid grid-cols-7 border-b border-ink/15 pb-2 text-sm">{["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <span key={d} className="px-2">{d}</span>)}</div>
        <ol className="grid grid-cols-7 border-l border-ink/15">
          {days.map((d) => (
            <li key={d} className={cn("min-h-28 min-w-0 border-b border-r border-ink/15 p-2", !d.startsWith(month) && "bg-ink/[0.03]")}>
              <span className={cn("num inline-grid size-7 place-items-center text-sm", d === today ? "rounded-full bg-brand text-white" : !d.startsWith(month) && "quiet")}>{Number(d.slice(8))}</span>
              {posts.filter((p) => p.day === d).map((p) => (
                <Link key={p.id} href={`/app/posts/${p.id}`} className="group mt-1.5 block">
                  <Creative post={p} />
                  <span className="mt-1.5 flex items-center gap-1.5 text-[0.8125rem]"><Dot status={p.status} /><span className="num truncate">{PLATFORM_LABEL[p.platform]}, {p.timeLabel}</span></span>
                  <span className="line-clamp-2 text-[0.8125rem] font-medium leading-snug group-hover:text-brand">{p.headline}</span>
                </Link>
              ))}
            </li>
          ))}
        </ol>
      </div>
      <ol className="lg:hidden">
        {posts.map((p) => (
          <li key={p.id} className="border-t border-ink/15 py-4"><Link href={`/app/posts/${p.id}`} className="grid grid-cols-[6rem_minmax(0,1fr)] gap-4"><span><Creative post={p} /></span><span><span className="num quiet block text-sm">{p.dayLabel}, {p.timeLabel}</span><span className="block font-medium leading-snug">{p.headline}</span><span className="quiet mt-1 flex items-center gap-2 text-sm"><Dot status={p.status} />{PLATFORM_LABEL[p.platform]}</span></span></Link></li>
        ))}
      </ol>
      <p className="quiet mt-5 flex flex-wrap gap-x-6 gap-y-2 text-sm">{["PENDING_REVIEW", "APPROVED", "PUBLISHED"].map((s) => <span key={s} className="flex items-center gap-2"><Dot status={s} />{STATUS_LABEL[s]}</span>)}</p>
    </div>
  );
}
