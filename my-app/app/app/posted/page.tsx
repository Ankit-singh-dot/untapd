import Link from "next/link";
import { ActButton } from "@/components/app/act";
import { Empty, PageHead } from "@/components/app/kit";
import { Creative } from "@/components/app/post-frame";
import { StatLine } from "@/components/app/stats";
import { hasNumbers, percent, short } from "@/lib/numbers";
import { refreshLinkedInStats, refreshMetaStats } from "@/lib/actions";
import { getWorkspace } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { linkedInStatsEnabled } from "@/lib/social/linkedin";
import { addDays, dayKey, getTimeZone, zoned } from "@/lib/time";
import { engagementRate, PLATFORM_LABEL, STAT_KEYS, STAT_LABEL } from "@/lib/types";
import { cn } from "@/lib/utils";
import { toView, type PostView } from "@/lib/view";
import { PostedRow } from "./row";

const RANGES = { "30": { label: "30 days", days: 30 }, "90": { label: "90 days", days: 90 }, all: { label: "All time", days: 0 } } as const;
const SORTS = { new: "Newest", top: "Most engaged" } as const;
type Range = keyof typeof RANGES;
type Sort = keyof typeof SORTS;

/** Likes, comments and reposts together: what "did well" means when views are not always known. */
const engaged = (p: PostView) => (p.stats?.likes ?? 0) + (p.stats?.comments ?? 0) + (p.stats?.reposts ?? 0);

function Chips<K extends string>({ options, current, href }: { options: Record<K, string>; current: K; href: (k: K) => string }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {(Object.keys(options) as K[]).map((k) => (
        <Link key={k} href={href(k)} aria-current={k === current ? "page" : undefined} className={cn("rounded-full border px-3.5 py-1.5 text-[0.9375rem] transition-colors", k === current ? "border-ink bg-ink text-white" : "border-ink/20 hover:border-ink")}>
          {options[k]}
        </Link>
      ))}
    </div>
  );
}

export default async function PostedPage({ searchParams }: { searchParams: Promise<{ range?: string; sort?: string }> }) {
  const w = await getWorkspace();
  const tz = await getTimeZone();
  const q = await searchParams;
  const range: Range = q.range && q.range in RANGES ? (q.range as Range) : "30";
  const sort: Sort = q.sort && q.sort in SORTS ? (q.sort as Sort) : "new";
  const since = RANGES[range].days ? zoned(addDays(dayKey(new Date(), tz), 1 - RANGES[range].days), "00:00", tz) : undefined;

  const [rows, accounts] = await Promise.all([
    prisma.post.findMany({ where: { workspaceId: w.id, status: "PUBLISHED", ...(since && { publishedAt: { gte: since } }) }, orderBy: [{ publishedAt: "desc" }, { scheduledFor: "desc" }], take: 200 }),
    prisma.integration.findMany({ where: { workspaceId: w.id, platform: { in: ["LINKEDIN", "FACEBOOK", "INSTAGRAM"] }, isConnected: true }, select: { platform: true } }),
  ]);
  const connected = new Set(accounts.map((i) => i.platform));
  const posts = rows.map((p) => toView(p, tz));
  const measured = posts.filter((p) => hasNumbers(p.stats));
  const list = sort === "top" ? [...posts].sort((a, b) => engaged(b) - engaged(a) || (b.stats?.views ?? 0) - (a.stats?.views ?? 0)) : posts;
  const best = measured.length > 1 ? [...measured].sort((a, b) => engaged(b) - engaged(a) || (b.stats?.views ?? 0) - (a.stats?.views ?? 0))[0] : null;

  const total = Object.fromEntries(STAT_KEYS.map((k) => [k, measured.reduce((s, p) => s + (p.stats?.[k] ?? 0), 0)])) as Record<(typeof STAT_KEYS)[number], number>;
  const withViews = measured.filter((p) => p.stats?.views);
  const avgRate = withViews.length ? withViews.reduce((s, p) => s + (engagementRate(p.stats) ?? 0), 0) / withViews.length : null;
  const missing = posts.length - measured.length;
  const href = (patch: Partial<{ range: Range; sort: Sort }>) => `?${new URLSearchParams({ range, sort, ...patch })}`;
  const auto = linkedInStatsEnabled() && connected.has("LINKEDIN");
  // Facebook and Instagram numbers can be read for posts sent from here.
  const meta = (["FACEBOOK", "INSTAGRAM"] as const).filter((p) => connected.has(p) && posts.some((x) => x.platform === p && x.detail.remoteId));

  return (
    <div className="space-y-10">
      <PageHead
        title={posts.length ? `${posts.length} ${posts.length === 1 ? "post" : "posts"} out` : "Posted"}
        action={auto || meta.length ? (
          <div className="flex flex-wrap gap-2">
            {auto && <ActButton className="btn btn-line" busy="Updating…" run={refreshLinkedInStats.bind(null, undefined)}>Update from LinkedIn</ActButton>}
            {meta.map((p) => <ActButton key={p} className="btn btn-line" busy="Updating…" run={refreshMetaStats.bind(null, p, undefined)}>Update from {p === "FACEBOOK" ? "Facebook" : "Instagram"}</ActButton>)}
          </div>
        ) : undefined}
      >
        Everything that has gone out, and how each one did.{" "}
        {auto || meta.length ? "Numbers from connected accounts update when you press the button; type in the rest." : "Add numbers from each post in a few seconds, and see which ones people respond to."}
      </PageHead>

      <div className="flex flex-wrap items-center justify-between gap-4">
        <Chips options={Object.fromEntries(Object.entries(RANGES).map(([k, v]) => [k, v.label])) as Record<Range, string>} current={range} href={(k) => href({ range: k })} />
        <Chips options={SORTS} current={sort} href={(k) => href({ sort: k })} />
      </div>

      {posts.length > 0 && (
        <dl className="grid grid-cols-2 gap-x-8 gap-y-7 border-y border-ink/15 py-7 sm:grid-cols-3 xl:grid-cols-6">
          <div><dt className="quiet text-[0.9375rem]">Posts out</dt><dd className="num font-display text-4xl font-medium tracking-[-0.03em]">{posts.length}</dd></div>
          {STAT_KEYS.map((k) => (
            <div key={k}><dt className="quiet text-[0.9375rem]">{STAT_LABEL[k]}</dt><dd className="num font-display text-4xl font-medium tracking-[-0.03em]">{measured.length ? short(total[k]) : "–"}</dd></div>
          ))}
          <div><dt className="quiet text-[0.9375rem]">Average engagement</dt><dd className="num font-display text-4xl font-medium tracking-[-0.03em]">{avgRate !== null ? percent(avgRate) : "–"}</dd></div>
        </dl>
      )}

      {posts.length > 0 && missing > 0 && (
        <p className="border-l-4 border-[#d97706] bg-white px-4 py-3 text-[0.9375rem]">
          {missing === posts.length ? "No numbers yet." : `${missing} of ${posts.length} posts have no numbers yet.`} Press <strong className="font-medium">Add numbers</strong> on a post and copy them from {auto ? "the platform, or update LinkedIn ones above" : "the platform"}. The totals only count posts with numbers.
        </p>
      )}

      {best && hasNumbers(best.stats) && (
        <section aria-labelledby="best" className="grid gap-6 bg-brand p-6 text-white sm:grid-cols-[10rem_minmax(0,1fr)] sm:p-8">
          <Link href={`/app/posts/${best.id}`} className="block self-start" tabIndex={-1} aria-hidden><Creative post={best} /></Link>
          <div className="min-w-0">
            <p id="best" className="text-sm text-white/80">Your best post {range === "all" ? "so far" : `in ${RANGES[range].label}`}</p>
            <Link href={`/app/posts/${best.id}`} className="mt-2 block font-display text-2xl font-medium leading-tight tracking-[-0.02em] hover:underline md:text-3xl">{best.headline}</Link>
            <StatLine stats={best.stats} className="mt-4 text-lg" />
            <p className="mt-4 max-w-xl text-[0.9375rem] leading-relaxed text-white/85">
              {PLATFORM_LABEL[best.platform]}, posted {best.postedLabel ?? best.dayLabel}. Look at what it says and how it opens, and plan the next one along the same lines.
            </p>
          </div>
        </section>
      )}

      {posts.length ? (
        <ol className="border-b border-ink/15">{list.map((p) => <PostedRow key={p.id} post={p} />)}</ol>
      ) : (
        <Empty>
          Nothing posted {range === "all" ? "yet" : `in the last ${RANGES[range].label}`}. Approve a post in <Link href="/app/approvals" className="text-ink underline underline-offset-4">Review</Link>, then post it from its page. It shows up here with its numbers.
        </Empty>
      )}
    </div>
  );
}
