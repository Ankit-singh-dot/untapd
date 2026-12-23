import "server-only";
import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { toJson } from "@/lib/json";
import type { BrandBrain } from "@/lib/brand-brain";
import { marketRules, writeAds, writeMails, writePost, type PostIdea } from "@/lib/strategist";
import { addDays, dayKey, POST_TIME, zoned } from "@/lib/time";
import type { GtmInitiative, PlatformName } from "@/lib/types";

const shortCode = () => randomBytes(4).toString("base64url").replace(/[-_]/g, "x").toLowerCase();

function preferredPlatforms(brain: BrandBrain): PlatformName[] {
  const chosen = (brain.answers?.channels ?? []).map((c) => c.toUpperCase());
  const out: PlatformName[] = [];
  if (chosen.some((c) => c.includes("LINKEDIN")) || brain.profile.archetype === "B2B_SERVICE" || brain.profile.archetype === "SAAS_TECH") out.push("LINKEDIN");
  if (chosen.some((c) => c.includes("INSTAGRAM")) || brain.profile.archetype === "D2C_BRAND" || brain.profile.archetype === "LOCAL_MULTI_BRANCH") out.push("INSTAGRAM");
  if (chosen.some((c) => c.includes("EMAIL"))) out.push("EMAIL");
  if (chosen.some((c) => c.includes("BLOG"))) out.push("BLOG");
  return out.length ? [...new Set(out)] : ["LINKEDIN", "INSTAGRAM"];
}

/**
 * Compiles one GTM initiative into real workspace deliverables (Tasks, Campaigns + Ads, LeadForm + TrackedLink,
 * MailCampaign sequences, or social Posts) grounded in the Brand Brain.
 */
export async function deployGtmInitiativeToWorkspace(
  brain: BrandBrain,
  initiative: GtmInitiative,
  tz: string,
): Promise<string> {
  const workspaceId = brain.workspaceId;
  const today = dayKey(new Date(), tz);
  const brief = brain.brief ?? {
    name: brain.name,
    oneLine: brain.brandKit?.elevatorPitch || brain.name,
    sells: [],
    audience: brain.brandKit?.targetAudience || "Ideal buyers",
    voice: { words: ["clear", "direct", "credible"], sample: "" },
    proof: [],
    gaps: [],
    questions: [],
  };
  const market = marketRules(brain.preferences);
  const avoid = brain.preferences?.avoidWords ?? [];
  const bigIdea = brain.strategy?.positioning.statement || brain.strategy?.messaging.tagline || brief.oneLine;
  const siteText = brain.scan?.text ?? "";
  const platforms = preferredPlatforms(brain);

  const pictures = await prisma.mediaAsset.findMany({
    where: { brandKit: { workspaceId }, archived: false, data: { not: null } },
    select: { id: true, description: true, name: true },
    take: 8,
  });

  if (initiative.deliverableType === "lead_form") {
    const slugBase = initiative.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 28) || "offer";
    const slug = `${slugBase}-${shortCode()}`;
    const bofuOffer = brain.gtm?.funnel.bofu.primaryOffer || initiative.title;
    const cta = brain.gtm?.funnel.bofu.cta || "Book now";
    const form = await prisma.leadForm.create({
      data: {
        workspaceId,
        slug,
        title: initiative.title.slice(0, 100),
        intro: `${bofuOffer}. ${initiative.why}`.slice(0, 480),
        question: brain.answers?.objection ? `What matters most to you right now?` : "What are you trying to solve right now?",
        button: cta.slice(0, 28),
        assetId: pictures[0]?.id ?? null,
      },
    });
    const baseUrl = (process.env.NEXT_PUBLIC_APP_URL || "https://www.thinkuntapd.com").replace(/\/$/, "");
    await prisma.trackedLink.create({
      data: {
        workspaceId,
        code: shortCode(),
        label: `GTM: ${initiative.title.slice(0, 50)}`,
        destination: `${baseUrl}/f/${form.slug}?utm_source=gtm&utm_medium=funnel&utm_campaign=${slugBase}`,
        source: "gtm",
        medium: "funnel",
        campaign: slugBase,
      },
    });
    await prisma.task.create({
      data: {
        workspaceId,
        title: `Share lead form link for "${initiative.title}"`,
        why: initiative.why,
        area: "leads",
        week: 1,
        minutes: 20,
      },
    });
    return "Lead form, tracked link, and rollout task created";
  }

  if (initiative.deliverableType === "mail_sequence") {
    const steps = await writeMails({
      brief,
      answers: brain.answers,
      purpose: `${initiative.title}. Context: ${initiative.why}`,
      trigger: "The reader showed interest or matches the target ICP.",
      count: 3,
      fields: ["company"],
      avoid,
      market,
      siteText,
    });
    await prisma.mailCampaign.create({
      data: {
        workspaceId,
        name: initiative.title.slice(0, 100),
        trigger: "NEW_LEAD",
        steps: toJson(steps),
        status: "DRAFT",
      },
    });
    return "3-step email sequence drafted in Email";
  }

  if (initiative.deliverableType === "campaign" || initiative.deliverableType === "content_sprint") {
    const start = addDays(today, 1);
    const ads = initiative.deliverableType === "campaign"
      ? await writeAds({
          brief,
          answers: brain.answers,
          offer: `${initiative.title} — ${brain.gtm?.funnel.bofu.primaryOffer || bigIdea}`,
          avoid,
          market,
        }).catch(() => null)
      : null;

    const campaign = await prisma.campaign.create({
      data: {
        workspaceId,
        title: initiative.title.slice(0, 120),
        goal: brain.gtm?.objective || initiative.why.slice(0, 190),
        idea: bigIdea.slice(0, 390),
        status: "active",
        startDate: zoned(start, "00:00", tz),
        endDate: zoned(addDays(start, 20), "23:59", tz),
        ...(ads ? { ads: toJson({ ...ads, offer: initiative.title }) } : {}),
      },
    });

    const count = initiative.deliverableType === "content_sprint" ? 4 : 3;
    const angles = brain.strategy?.messaging.pillars.flatMap((p) => p.sampleAngles.map((a) => ({ pillar: p.name, angle: a }))) ?? [];
    for (let i = 0; i < count; i++) {
      const plat = platforms[i % platforms.length];
      const pic = pictures[i % Math.max(1, pictures.length)];
      const format = plat === "EMAIL" ? "EMAIL" : plat === "BLOG" ? "BLOG_POST" : i % 2 === 1 ? "CAROUSEL" : "STILL_IMAGE";
      const idea: PostIdea = {
        platform: plat === "YOUTUBE" ? "INSTAGRAM" : plat,
        format,
        angle: angles[i]?.angle || `${initiative.title}: ${initiative.why}`,
        pillar: angles[i]?.pillar || "",
        proof: (i % Math.max(1, brief.proof.length)) + 1,
        picture: pic ? 1 : 0,
        layout: pic ? (i % 2 === 0 ? "band" : "split") : "type",
        fromAnswer: "",
        day: i * 2 + 1,
        opening: i,
      };
      try {
        const copy = await writePost({
          brief,
          answers: brain.answers,
          idea,
          bigIdea,
          shows: pic?.description || pic?.name,
          avoid,
          market,
          siteText,
        });
        await prisma.post.create({
          data: {
            workspaceId,
            campaignId: campaign.id,
            platform: idea.platform,
            format: idea.format,
            headline: copy.headline,
            overlay: copy.overlay,
            bodyText: copy.body,
            layout: idea.layout,
            assetId: pic?.id ?? null,
            detail: toJson(copy.detail),
            status: "PENDING_REVIEW",
            scheduledFor: zoned(addDays(start, i * 2), POST_TIME[idea.platform], tz),
          },
        });
      } catch (e) {
        console.error("GTM post draft failed:", e);
      }
    }
    return `Campaign${ads ? " + ads" : ""} + ${count} post drafts added to Calendar`;
  }

  // Default: concrete GTM task
  await prisma.task.create({
    data: {
      workspaceId,
      title: initiative.title.slice(0, 200),
      why: initiative.why,
      area: initiative.area || "content",
      week: 1,
      minutes: initiative.minutes ?? 45,
    },
  });
  return "Task added to your workspace";
}
