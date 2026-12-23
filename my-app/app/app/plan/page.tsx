import Link from "next/link";
import { ActForm } from "@/components/app/act";
import { Empty, PageHead, Section } from "@/components/app/kit";
import { TaskList } from "@/components/app/task-list";
import { addTask } from "@/lib/actions";
import { getWorkspace } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import type { Answers, Brief, Plan } from "@/lib/types";

export default async function PlanPage() {
  const w = await getWorkspace();
  const plan = w.plan as unknown as Plan | null;
  const brief = w.brief as unknown as Brief | null;
  const answers = w.answers as unknown as Answers | null;
  const hasStrategyOrGtm = !!(w.brandStrategy || w.gtmPlan);
  const tasks = await prisma.task.findMany({ where: { workspaceId: w.id }, orderBy: [{ week: "asc" }, { createdAt: "asc" }] });
  if (!plan && !tasks.length) {
    return (
      <>
        <PageHead title="4-week tasks" />
        <Empty>
          <Link href="/onboarding" className="text-ink underline underline-offset-4">Read your site</Link> or deploy phases from <Link href="/app/gtm" className="text-ink underline underline-offset-4">GTM plan</Link> to populate your weekly tasks.
        </Empty>
      </>
    );
  }
  return (
    <div className="space-y-14">
      <PageHead
        title={hasStrategyOrGtm ? "4-week execution tasks" : (plan?.idea ?? "4-week tasks")}
        action={
          <>
            <Link href="/app/strategy" className="btn btn-line">Brand Strategy</Link>
            <Link href="/app/gtm" className="btn btn-main">90-Day GTM</Link>
            <Link href="/onboarding" className="btn btn-line">Plan again</Link>
          </>
        }
      >
        {hasStrategyOrGtm
          ? "Weekly operational checklist fed by your audits, GTM deployments, and vCMO reviews."
          : plan?.ideaWhy}
      </PageHead>

      {!hasStrategyOrGtm && plan && (
        <>
          <div className="grid gap-14 xl:grid-cols-2">
            <Section title="Where you stand"><p className="text-xl leading-snug">{plan.position}</p>{answers && <p className="quiet mt-4">Goal: {answers.goal.toLowerCase()}{w.goalTarget ? `, ${w.goalTarget} in 90 days` : ""}.</p>}</Section>
            <Section title="What you talk about"><ul>{plan.pillars.map((p) => <li key={p.name} className="border-t border-ink/10 py-3 first:border-t-0 first:pt-0"><p className="text-lg font-medium">{p.name}</p><p className="quiet leading-relaxed">{p.about}</p></li>)}</ul></Section>
          </div>
          <Section title="What each channel is for">
            <div className="overflow-x-auto"><table className="w-full min-w-[34rem] text-left"><thead className="quiet text-sm"><tr><th className="pb-2 font-normal">Channel</th><th className="pb-2 font-normal">Job</th><th className="pb-2 font-normal">How often</th></tr></thead><tbody>{plan.channels.map((c) => <tr key={c.name} className="border-t border-ink/10 align-top"><td className="py-3 pr-6 font-medium">{c.name}</td><td className="py-3 pr-6">{c.role}</td><td className="quiet py-3">{c.rhythm}</td></tr>)}</tbody></table></div>
          </Section>
        </>
      )}

      <Section title="Four weeks">
        <div className="space-y-10">
          {[1, 2, 3, 4].map((n) => {
            const list = tasks.filter((t) => t.week === n);
            return (
              <div key={n} className="grid gap-x-10 gap-y-3 lg:grid-cols-[16rem_minmax(0,1fr)]">
                <div><h3 className="text-xl font-medium">Week {n}</h3><p className="quiet mt-1 leading-relaxed">{plan?.weeks.find((x) => x.week === n)?.focus}</p></div>
                {list.length ? <TaskList removable tasks={list.map((t) => ({ id: t.id, title: t.title, why: t.why, area: t.area, minutes: t.minutes, done: !!t.doneAt }))} /> : <p className="quiet">Nothing added yet.</p>}
              </div>
            );
          })}
        </div>
        <ActForm action={addTask} submit="Add job" main={false} className="mt-10 max-w-3xl border-t border-ink/15 pt-6">
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_9rem_8rem]">
            <label><span className="label">Add a job</span><input name="title" required maxLength={200} className="field" placeholder="Ask three customers for a review" /></label>
            <label><span className="label">Area</span><select name="area" className="field">{["content", "site", "leads", "email", "ads", "brand", "branch", "partners"].map((a) => <option key={a}>{a}</option>)}</select></label>
            <label><span className="label">Week</span><select name="week" className="field">{[1, 2, 3, 4].map((a) => <option key={a}>{a}</option>)}</select></label>
          </div>
        </ActForm>
      </Section>
      {brief && brief.proof.length > 0 && <Section title="Proof to use"><ul className="grid gap-x-12 sm:grid-cols-2">{brief.proof.map((p) => <li key={p.quote} className="border-t border-ink/10 py-4"><p className="font-medium">{p.claim}</p><p className="mt-1 font-serif text-lg italic text-ink/70">&ldquo;{p.quote}&rdquo;</p></li>)}</ul></Section>}
    </div>
  );
}
