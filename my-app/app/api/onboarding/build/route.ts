import { z } from "zod";
import { getWorkspaceId } from "@/lib/auth";
import { prisma, withDbRetry } from "@/lib/prisma";
import { streamEvents } from "@/lib/stream";
import { toJson } from "@/lib/json";
import { marketRules, writePlan, writePost } from "@/lib/strategist";
import { inferBrandProfile } from "@/lib/brand-brain";
import { isPortrait, type Answers, type BrandProfile, type Brief, type ScanSummary } from "@/lib/types";
import { addDays, dayKey, getTimeZone, POST_TIME, zoned } from "@/lib/time";

export const maxDuration = 180;

const text = (max: number) => z.string().trim().max(max).catch("");
const answersSchema = z.object({
  goal: z.string().trim().min(1).max(200),
  goalTarget: z.number().int().positive().max(1_000_000).optional().catch(undefined),
  lastWin: text(800), objection: text(800), hours: text(80),
  channels: z.array(z.string().max(40)).max(8).catch([]),
  custom: z.array(z.object({ ask: text(300), answer: text(400) })).max(4).catch([]),
});

export async function POST(request: Request) {
  const workspaceId = await getWorkspaceId();
  if (!workspaceId) return Response.json({ error: "Sign in first" }, { status: 401 });
  const parsed = answersSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Choose a goal first" }, { status: 400 });
  const answers: Answers = parsed.data;
  const tz = await getTimeZone();

  return streamEvents(async (send) => {
    const workspace = await prisma.workspace.findUniqueOrThrow({
      where: { id: workspaceId },
      include: { preferences: true, brandKit: { select: { mediaItems: { where: { archived: false }, orderBy: { createdAt: "asc" }, take: 14, select: { id: true, description: true, name: true } } } } },
    });
    const brief = workspace.brief as unknown as Brief | null;
    if (!brief) throw new Error("Read your site first, then we can plan from it.");
    const scan = workspace.scan as unknown as ScanSummary | null;
    // Set on the Replies screen, so answering these questions again must not lose it.
    const kept = (workspace.answers as unknown as Answers | null)?.bookingUrl;
    const avoid = workspace.preferences?.avoidWords ?? [];
    const usable = (workspace.brandKit?.mediaItems ?? []).map((m) => ({ id: m.id, shows: m.description || m.name }));
    const scenes = usable.filter((p) => !isPortrait(p.shows));
    const pictures = scenes.length ? scenes : usable;
    const market = marketRules(workspace.preferences);
    const today = dayKey(new Date(), tz);

    const { plan, campaign, tasks, posts } = await writePlan({ brief, answers, pictures, market, month: new Intl.DateTimeFormat("en", { month: "long", year: "numeric" }).format(new Date()) });
    const start = addDays(today, 1);
    // Planning again sets the last plan aside: unapproved posts become drafts, and its unfinished jobs go.
    // Jobs a person added have no reason attached, so those stay.
    const earlier = await prisma.campaign.findMany({ where: { workspaceId, status: "active", idea: { not: null } }, select: { id: true, idea: true } });
    const oldPlan = (workspace.plan as { idea?: string } | null)?.idea;
    const replaced = earlier.filter((c) => c.idea === oldPlan).map((c) => c.id);
    if (replaced.length) {
      await prisma.$transaction([
        prisma.post.updateMany({ where: { workspaceId, campaignId: { in: replaced }, status: "PENDING_REVIEW" }, data: { status: "DRAFT" } }),
        prisma.campaign.updateMany({ where: { workspaceId, id: { in: replaced } }, data: { status: "done" } }),
        prisma.task.deleteMany({ where: { workspaceId, doneAt: null, why: { not: null } } }),
      ]);
    }
    const saved = await prisma.campaign.create({
      data: { workspaceId, title: campaign, status: "active", goal: answers.goal, idea: plan.idea, startDate: zoned(start, "00:00", tz), endDate: zoned(addDays(start, 27), "23:59", tz) },
    });
    const open = new Set((await prisma.task.findMany({ where: { workspaceId, doneAt: null }, select: { title: true } })).map((t) => t.title));
    const existingProfile = workspace.brandProfile as unknown as BrandProfile | null;
    const enrichedProfile = existingProfile
      ? {
          ...existingProfile,
          bottleneck: answers.objection || existingProfile.bottleneck,
          updatedAt: new Date().toISOString(),
        }
      : await inferBrandProfile({ brief, socials: scan?.socials, siteText: scan?.text, answers });
    await withDbRetry(() =>
      prisma.$transaction([
        prisma.workspace.update({
          where: { id: workspaceId },
          data: {
            answers: toJson({ ...answers, bookingUrl: kept }),
            plan: toJson(plan),
            brandProfile: toJson(enrichedProfile),
            goalTarget: answers.goalTarget ?? null,
          },
        }),
        prisma.task.createMany({ data: tasks.filter((t) => !open.has(t.title)).map((t) => ({ workspaceId, title: t.title, why: t.why, area: t.area, week: Math.round(t.week), minutes: Math.round(t.minutes) })) }),
      ]),
    );
    send({ t: "plan", plan, campaign, tasks, posts: posts.map((p) => ({ platform: p.platform, format: p.format, angle: p.angle })) });

    let made = 0;
    const missed: number[] = [];
    const write = async (i: number, last = false) => {
      const idea = posts[i];
      const picture = idea.picture ? pictures[idea.picture - 1] : undefined;
      try {
        const copy = await writePost({ brief, answers, idea, bigIdea: plan.idea, shows: picture?.shows, avoid, market, siteText: scan?.text ?? "" });
        const post = await prisma.post.create({
          data: {
            workspaceId, campaignId: saved.id, format: idea.format, platform: idea.platform,
            headline: copy.headline, bodyText: copy.body, overlay: copy.overlay, layout: idea.layout,
            assetId: picture?.id, detail: toJson(copy.detail), status: "PENDING_REVIEW",
            scheduledFor: zoned(addDays(start, Math.round(idea.day)), POST_TIME[idea.platform], tz),
          },
        });
        made++;
        send({ t: "post", i, post: { ...post, scheduledFor: post.scheduledFor.toISOString(), v: post.updatedAt.getTime() } });
      } catch (error) {
        console.error(error);
        if (last) send({ t: "skipped", i });
        else missed.push(i);
      }
    };
    // Two at a time stays inside the model's per-minute allowance and keeps the reveal moving.
    for (let i = 0; i < posts.length; i += 2) await Promise.all([write(i), ...(i + 1 < posts.length ? [write(i + 1)] : [])]);
    for (const i of missed) await write(i, true);
    if (!made) throw new Error("The plan is saved, but the posts could not be written. Try again in a minute.");
    await prisma.workspace.update({ where: { id: workspaceId }, data: { onboardedAt: workspace.onboardedAt ?? new Date() } });
    send({ t: "done" });
  });
}
