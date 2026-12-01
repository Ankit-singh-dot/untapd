import Link from "next/link";
import { ActForm, Reveal } from "@/components/app/act";
import { Empty, PageHead } from "@/components/app/kit";
import { Creative } from "@/components/app/post-frame";
import { createCampaign } from "@/lib/actions";
import { getWorkspace } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { addDays, dayKey, getTimeZone, showDay } from "@/lib/time";
import { toView } from "@/lib/view";

export default async function CampaignsPage() {
  const w = await getWorkspace();
  const tz = await getTimeZone();
  const today = dayKey(new Date(), tz);
  const list = await prisma.campaign.findMany({ where: { workspaceId: w.id }, orderBy: [{ status: "asc" }, { startDate: "desc" }], include: { posts: { orderBy: { scheduledFor: "asc" } } } });
  return (
    <div>
      <PageHead title="Campaigns and ads">One push, one goal, a start and an end. Open one to add posts, set a budget and write ads to test.</PageHead>
      <Reveal label="New campaign" className="mb-10 max-w-4xl">
        <ActForm action={createCampaign} submit="Create campaign">
          <div className="grid gap-4 sm:grid-cols-2">
            <label><span className="label">Name</span><input name="title" required maxLength={120} className="field" placeholder="Winter bookings" /></label>
            <label><span className="label">What should happen?</span><input name="goal" required maxLength={200} className="field" placeholder="20 bookings before January" /></label>
            <label className="sm:col-span-2"><span className="label">The idea</span><textarea name="idea" maxLength={400} className="field" placeholder="Optional. What every post should say in its own way." /></label>
            <label><span className="label">Starts</span><input type="date" name="start" required defaultValue={today} className="field" /></label>
            <label><span className="label">Ends</span><input type="date" name="end" required defaultValue={addDays(today, 27)} className="field" /></label>
            <label><span className="label">Budget</span><input name="budget" inputMode="numeric" className="field" placeholder="Optional" /></label>
          </div>
        </ActForm>
      </Reveal>
      {list.length ? (
        <ul>
          {list.map((c) => (
            <li key={c.id} className="border-t border-ink/15">
              <Link href={`/app/campaigns/${c.id}`} className="group grid items-center gap-x-10 gap-y-4 py-6 xl:grid-cols-[minmax(0,1fr)_auto]">
                <div><p className="quiet num text-[0.9375rem]">{showDay(c.startDate, tz)} to {showDay(c.endDate, tz)}{c.status === "done" && ", finished"}</p><h2 className="mt-1 font-display text-3xl font-medium tracking-[-0.03em] group-hover:text-brand">{c.title}</h2>{c.goal && <p className="mt-1">{c.goal}</p>}</div>
                <div className="flex flex-wrap items-start gap-2">{c.posts.slice(0, 5).map((p) => <div key={p.id} className="w-16 sm:w-20"><Creative post={toView(p, tz)} /></div>)}</div>
              </Link>
            </li>
          ))}
        </ul>
      ) : <Empty>No campaigns yet.</Empty>}
    </div>
  );
}
