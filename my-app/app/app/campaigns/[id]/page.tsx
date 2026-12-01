import Link from "next/link";
import { notFound } from "next/navigation";
import { ActButton, Copy, Reveal } from "@/components/app/act";
import { Dot, Empty, PageHead, Section } from "@/components/app/kit";
import { NewPost } from "@/components/app/new-post";
import { Creative } from "@/components/app/post-frame";
import { setCampaign } from "@/lib/actions";
import { getWorkspace } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import type { AdSet } from "@/lib/strategist";
import { addDays, dayKey, getTimeZone, showDay } from "@/lib/time";
import { PLATFORM_LABEL } from "@/lib/types";
import { toView } from "@/lib/view";
import { AdsForm, Budget } from "./ads-form";

export default async function CampaignPage({ params }: { params: Promise<{ id: string }> }) {
  const w = await getWorkspace();
  const tz = await getTimeZone();
  const c = await prisma.campaign.findFirst({ where: { id: (await params).id, workspaceId: w.id }, include: { posts: { orderBy: { scheduledFor: "asc" } } } });
  if (!c) notFound();
  const pictures = await prisma.mediaAsset.findMany({ where: { brandKit: { workspaceId: w.id }, archived: false, data: { not: null } }, select: { id: true, description: true }, take: 30 });
  const ads = c.ads as unknown as (AdSet & { offer: string }) | null;
  const out = c.posts.filter((p) => p.status === "PUBLISHED").length;
  return (
    <div className="space-y-14">
      <PageHead title={c.title} action={c.status === "done" ? <ActButton run={setCampaign.bind(null, c.id, { status: "active" })}>Open again</ActButton> : <ActButton run={setCampaign.bind(null, c.id, { status: "done" })}>Finish campaign</ActButton>}>{c.idea ?? c.goal}</PageHead>
      <dl className="grid gap-6 sm:grid-cols-4">
        <div><dt className="quiet text-[0.9375rem]">Goal</dt><dd className="mt-1 font-medium">{c.goal ?? "Not set"}</dd></div>
        <div><dt className="quiet text-[0.9375rem]">Runs</dt><dd className="num mt-1 font-medium">{showDay(c.startDate, tz)} to {showDay(c.endDate, tz)}</dd></div>
        <div><dt className="quiet text-[0.9375rem]">Posts out</dt><dd className="num mt-1 font-medium">{out} of {c.posts.length}</dd></div>
        <div><dt className="quiet mb-1 text-[0.9375rem]">Budget</dt><dd><Budget id={c.id} value={c.budget} /></dd></div>
      </dl>
      <Section title="Posts">
        <Reveal label="Add a post" className="mb-8 max-w-4xl"><NewPost campaignId={c.id} campaigns={[{ id: c.id, title: c.title }]} day={addDays(dayKey(new Date(), tz), 1)} pictures={pictures.map((p) => ({ id: p.id, shows: p.description ?? "" }))} /></Reveal>
        {c.posts.length ? <ul className="grid grid-cols-2 items-start gap-x-5 gap-y-8 md:grid-cols-3 xl:grid-cols-4">{c.posts.map((p) => { const v = toView(p, tz); return <li key={v.id}><Link href={`/app/posts/${v.id}`} className="group block"><Creative post={v} /><p className="num quiet mt-3 flex items-center gap-2 text-sm"><Dot status={v.status} />{PLATFORM_LABEL[v.platform]}, {v.dayLabel}</p><p className="mt-1 font-medium leading-snug group-hover:text-brand">{v.headline}</p></Link></li>; })}</ul> : <Empty>No posts in this campaign yet.</Empty>}
      </Section>
      <Section title="Ads to test">
        <AdsForm id={c.id} offer={ads?.offer ?? ""} />
        {ads && (
          <div className="mt-10 grid gap-12 xl:grid-cols-2">
            <div>
              <h3 className="text-lg font-medium">Google search</h3>
              <div className="sheet mt-3 p-4"><p className="text-sm text-black/60">Sponsored</p><p className="mt-1 text-xl leading-snug text-[#1a0dab]">{ads.search.headlines.slice(0, 3).join(" | ")}</p><p className="mt-1 text-[0.9375rem] leading-snug">{ads.search.descriptions[0]}</p></div>
              <Lines title="Headlines, 30 characters" items={ads.search.headlines} />
              <Lines title="Descriptions, 90 characters" items={ads.search.descriptions} />
              <Lines title="Keywords to buy" items={ads.search.keywords} />
              <Lines title="Words to exclude" items={ads.search.negatives} />
            </div>
            <div>
              <h3 className="text-lg font-medium">Instagram and Facebook</h3>
              <ul className="mt-3 space-y-4">{ads.social.map((s) => <li key={s.hook} className="sheet p-5"><div className="flex items-baseline justify-between gap-4"><p className="font-medium">Tests: {s.hook}</p><Copy className="btn btn-text text-sm" text={`${s.text}\n\n${s.headline}`}>Copy</Copy></div><p className="mt-3 whitespace-pre-line leading-relaxed">{s.text}</p><p className="mt-3 text-lg font-medium">{s.headline}</p><p className="quiet mt-3 text-[0.9375rem]">Show to: {s.audience}</p></li>)}</ul>
              <p className="quiet mt-5 text-[0.9375rem] leading-relaxed">Run all three with the same budget for five days. Keep the one with the lowest cost per lead and log the spend under Results.</p>
            </div>
          </div>
        )}
      </Section>
    </div>
  );
}

function Lines({ title, items }: { title: string; items: string[] }) {
  return <div className="mt-6"><div className="flex items-baseline justify-between gap-4"><h4 className="font-sans font-medium">{title}</h4><Copy className="btn btn-text text-sm" text={items.join("\n")}>Copy all</Copy></div><ul className="mt-2">{items.map((x) => <li key={x} className="border-t border-ink/10 py-1.5">{x}</li>)}</ul></div>;
}
