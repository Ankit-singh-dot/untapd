"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireWorkspaceId } from "@/lib/auth";
import { renderPostCreative } from "@/lib/creative";
import { open as unseal, seal } from "@/lib/mail/vault";
import { fetchLinkedInStats, LinkedInAccessError, LinkedInAuthError, linkedInStatsEnabled, linkedInUrn, postToLinkedIn } from "@/lib/social/linkedin";
import { prisma, withDbRetry } from "@/lib/prisma";
import type { FacebookDetails } from "@/lib/social";
import { MetaAccessError, MetaAuthError } from "@/lib/social/facebook";
import { instagramUnified, refreshInstagramToken } from "@/lib/social/instagram";
import { facebookPostStats, IG_CAPTION_MAX, IG_CAROUSEL_MAX, IG_HASHTAG_MAX, igBase, instagramPostStats, postToFacebookPage, postToInstagram } from "@/lib/social/meta-publish";
import { publicImageUrl, publicImagesReachable } from "@/lib/social/public-image";
import { toJson } from "@/lib/json";
import { buildBrandBrain } from "@/lib/brand-brain";
import { runBrandAudit } from "@/lib/audit/brand";
import { runBranchAudit } from "@/lib/audit/branch";
import { runSeoAudit } from "@/lib/audit/seo";
import { runSocialAudit } from "@/lib/audit/social";
import { parseAnalyticsExport } from "@/lib/audit/social-live";
import type { AnyReport, BrandReport, SocialReport } from "@/lib/audit/types";
import { deployGtmInitiativeToWorkspace } from "@/lib/gtm-compiler";
import { serviceReady, service } from "@/lib/mail/service";
import { discoverInstagram, instagramHandle } from "@/lib/social/instagram-discovery";
import { auditSite, normaliseUrl, pickPages, prepareImage, readPage, type ParsedPage } from "@/lib/site";
import { writeBrandStrategy, writeGtmPlan, writeVcmoBrief } from "@/lib/strategy-engine";
import { marketRules, readCompetitor, writeAds, writePost, type PostIdea } from "@/lib/strategist";
import { getTimeZone, zoned, POST_TIME, addDays, dayKey } from "@/lib/time";
import {
  ARCHETYPES,
  BRAND_STAGES,
  GTM_MOTIONS,
  LAYOUTS,
  PLATFORMS,
  SALES_MOTIONS,
  type Answers,
  type BrandProfile,
  type BrandStrategy,
  type Brief,
  type GtmPlan,
  type Plan,
  type PostDetail,
  type PostStats,
  type ScanSummary,
  type VcmoBrief,
} from "@/lib/types";

export type Result = { ok: true; message?: string } | { ok: false; error: string };

const line = (max = 200) => z.string().trim().min(1, "Fill in every field marked as needed").max(max);
const optional = (max = 400) => z.string().trim().max(max).transform((s) => s || null).nullish();
const whole = z.union([z.literal("").transform(() => null), z.coerce.number().int().min(0).max(1_000_000_000)]).nullish();
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date");
const id = z.string().min(1).max(64);

/** Runs an action for the signed-in workspace and turns thrown errors into a message for the screen. */
async function run(work: (workspaceId: string) => Promise<string | void>): Promise<Result> {
  const workspaceId = await requireWorkspaceId();
  try {
    const message = await work(workspaceId);
    revalidatePath("/app", "layout");
    return { ok: true, message: message ?? undefined };
  } catch (error) {
    if (error instanceof z.ZodError) return { ok: false, error: error.issues[0]?.message ?? "Check the form" };
    // Prisma errors carry query details that should stay in the log.
    console.error(error);
    const known = error instanceof Error && !error.constructor.name.startsWith("Prisma");
    return { ok: false, error: known ? error.message : "That did not save. Try again." };
  }
}

const must = (count: number) => {
  if (!count) throw new Error("That is no longer here. Refresh the page.");
};

async function context(workspaceId: string) {
  const w = await prisma.workspace.findUniqueOrThrow({ where: { id: workspaceId }, include: { preferences: true } });
  const brief = w.brief as unknown as Brief | null;
  if (!brief) throw new Error("Set up your brand first, so there is something true to write from.");
  const strategy = w.brandStrategy as unknown as BrandStrategy | null;
  return {
    w,
    brief,
    answers: w.answers as unknown as Answers | null,
    plan: w.plan as unknown as Plan | null,
    strategy,
    scan: w.scan as unknown as ScanSummary | null,
    avoid: w.preferences?.avoidWords ?? [],
    market: marketRules(w.preferences),
  };
}

async function ownAsset(workspaceId: string, assetId?: string | null) {
  if (!assetId) return null;
  const asset = await prisma.mediaAsset.findFirst({ where: { id: assetId, brandKit: { workspaceId } }, select: { id: true, description: true, name: true } });
  if (!asset) throw new Error("That picture is no longer here.");
  return asset;
}

// ---- Posts ----

export async function setPostStatus(ids: string[], status: "APPROVED" | "PENDING_REVIEW" | "DRAFT") {
  return run(async (workspaceId) => {
    const s = z.enum(["APPROVED", "PENDING_REVIEW", "DRAFT"]).parse(status);
    const { count } = await prisma.post.updateMany({ where: { workspaceId, id: { in: z.array(id).max(200).parse(ids) }, status: { not: "PUBLISHED" } }, data: { status: s } });
    must(count);
  });
}

export async function updatePost(postId: string, input: { headline: string; overlay: string; body: string; layout: string; assetId: string | null; day: string; time: string; subject?: string; preheader?: string; slides?: string[] }) {
  return run(async (workspaceId) => {
    const d = z.object({
      headline: line(160), overlay: line(120), body: line(12000), layout: z.enum(LAYOUTS), assetId: id.nullable(), day,
      time: z.string().regex(/^\d{2}:\d{2}$/, "Choose a time"), subject: z.string().max(200).optional(), preheader: z.string().max(200).optional(), slides: z.array(z.string().trim().max(200)).max(8).optional(),
    }).parse(input);
    await ownAsset(workspaceId, d.assetId);
    const post = await prisma.post.findFirst({ where: { id: postId, workspaceId } });
    if (!post) throw new Error("That post is no longer here.");
    const detail = { ...((post.detail as PostDetail | null) ?? {}) };
    if (d.subject !== undefined) detail.subject = d.subject;
    if (d.preheader !== undefined) detail.preheader = d.preheader;
    if (d.slides) detail.slides = d.slides.filter(Boolean);
    await prisma.post.update({ where: { id: postId }, data: { headline: d.headline, overlay: d.overlay, bodyText: d.body, layout: d.layout, assetId: d.assetId, scheduledFor: zoned(d.day, d.time, await getTimeZone()), detail: toJson(detail) } });
  });
}

export async function clearChecks(postId: string) {
  return run(async (workspaceId) => {
    const post = await prisma.post.findFirst({ where: { id: postId, workspaceId } });
    if (!post) throw new Error("That post is no longer here.");
    await prisma.post.update({ where: { id: postId }, data: { detail: toJson({ ...((post.detail as object) ?? {}), checks: [] }) } });
  });
}

export async function rewritePost(postId: string, note: string) {
  return run(async (workspaceId) => {
    const ask = z.string().trim().min(3, "Say what should change").max(400).parse(note);
    const { brief, answers, plan, strategy, scan, avoid, market } = await context(workspaceId);
    const post = await prisma.post.findFirst({ where: { id: postId, workspaceId } });
    if (!post) throw new Error("That post is no longer here.");
    const old = (post.detail as PostDetail | null) ?? {};
    const asset = await ownAsset(workspaceId, post.assetId).catch(() => null);
    const idea: PostIdea = {
      platform: post.platform === "YOUTUBE" ? "INSTAGRAM" : post.platform,
      format: post.format === "SHORT_VIDEO" ? "STILL_IMAGE" : post.format,
      angle: `${post.headline}. Current text: ${post.bodyText.slice(0, 1200)}`,
      pillar: old.pillar ?? "", proof: brief.proof.findIndex((p) => p.quote === old.sourceQuote) + 1, picture: 0, layout: "band", fromAnswer: old.fromAnswer ?? "", day: 0, opening: 0,
    };
    const copy = await writePost({ brief, answers, idea, bigIdea: strategy?.positioning.statement ?? plan?.idea ?? brief.oneLine, shows: asset?.description ?? undefined, avoid, market, note: ask, siteText: scan?.text ?? "" });
    await prisma.post.update({ where: { id: postId }, data: { headline: copy.headline, overlay: copy.overlay, bodyText: copy.body, detail: toJson(copy.detail), status: "PENDING_REVIEW" } });
    return "Rewritten";
  });
}

export async function draftPost(form: FormData) {
  return run(async (workspaceId) => {
    const d = z.object({ platform: z.enum(PLATFORMS).exclude(["YOUTUBE"]), format: z.enum(["STILL_IMAGE", "CAROUSEL"]).catch("STILL_IMAGE"), angle: line(600), day, campaignId: optional(64), assetId: optional(64) }).parse(Object.fromEntries(form));
    const { brief, answers, plan, strategy, scan, avoid, market } = await context(workspaceId);
    const asset = await ownAsset(workspaceId, d.assetId);
    if (d.campaignId) must(await prisma.campaign.count({ where: { id: d.campaignId, workspaceId } }));
    const format = d.platform === "EMAIL" ? "EMAIL" : d.platform === "BLOG" ? "BLOG_POST" : d.format;
    const idea: PostIdea = { platform: d.platform, format, angle: d.angle, pillar: "", proof: 0, picture: 0, layout: asset ? "band" : "type", fromAnswer: "", day: 0, opening: 1 };
    const copy = await writePost({ brief, answers, idea, bigIdea: strategy?.positioning.statement ?? plan?.idea ?? brief.oneLine, shows: asset?.description ?? undefined, avoid, market, siteText: `${scan?.text ?? ""} ${d.angle}` });
    await prisma.post.create({ data: { workspaceId, campaignId: d.campaignId, platform: d.platform, format, headline: copy.headline, overlay: copy.overlay, bodyText: copy.body, layout: idea.layout, assetId: asset?.id, detail: toJson(copy.detail), status: "PENDING_REVIEW", scheduledFor: zoned(d.day, POST_TIME[d.platform], await getTimeZone()) } });
    return "Draft added to the calendar";
  });
}

export async function markPosted(postId: string, url: string) {
  return run(async (workspaceId) => {
    const link = z.union([z.literal(""), z.url({ protocol: /^https?$/ })]).parse(url.trim(), { error: () => "Paste the full link to the post, or leave it empty" });
    must((await prisma.post.updateMany({ where: { id: postId, workspaceId }, data: { status: "PUBLISHED", publishedAt: new Date(), publishedPostUrl: link || null } })).count);
  });
}

export async function unpost(postId: string) {
  return run(async (workspaceId) => must((await prisma.post.updateMany({ where: { id: postId, workspaceId }, data: { status: "APPROVED", publishedAt: null, publishedPostUrl: null } })).count));
}

/** Posts an approved LinkedIn post to the connected profile, with its picture or slides, and marks it as posted. */
export async function postNowToLinkedIn(postId: string) {
  return run(async (workspaceId) => {
    const post = await prisma.post.findFirst({ where: { id: postId, workspaceId } });
    if (!post) throw new Error("That is no longer here. Refresh the page.");
    if (post.platform !== "LINKEDIN") throw new Error("This post is not for LinkedIn.");
    const account = await prisma.integration.findFirst({ where: { workspaceId, platform: "LINKEDIN", isConnected: true } });
    if (!account) throw new Error("Connect LinkedIn in Accounts first.");
    const reconnect = "LinkedIn needs you to connect again. Go to Accounts, disconnect LinkedIn and connect it again.";
    if (account.tokenExpiresAt && account.tokenExpiresAt < new Date()) throw new Error(reconnect);
    let token: string;
    try {
      token = unseal(account.accessToken, workspaceId);
    } catch {
      throw new Error(reconnect);
    }

    // Claimed first, so a second click cannot post it twice.
    const claimed = await prisma.post.updateMany({ where: { id: postId, workspaceId, status: "APPROVED" }, data: { status: "PUBLISHED", publishedAt: new Date() } });
    if (!claimed.count) throw new Error(post.status === "PUBLISHED" ? "This post is already out." : "Approve the post first.");
    try {
      const detail = (post.detail as PostDetail | null) ?? {};
      const count = post.format === "CAROUSEL" ? (detail.slides?.length ?? 0) + 1 : 1;
      const images = await Promise.all(Array.from({ length: count }, async (_, n) => Buffer.from(await (await renderPostCreative(post, workspaceId, n)).arrayBuffer())));
      const text = [post.bodyText, detail.hashtags?.join(" ")].filter(Boolean).join("\n\n");
      const url = await postToLinkedIn(token, { text, images, alt: post.overlay || post.headline });
      await prisma.post.update({ where: { id: postId }, data: { publishedPostUrl: url } });
      return "Posted to LinkedIn";
    } catch (error) {
      await prisma.post.update({ where: { id: postId }, data: { status: "APPROVED", publishedAt: null } });
      if (error instanceof LinkedInAuthError) throw new Error(reconnect);
      throw error;
    }
  });
}

type MetaPlatform = "FACEBOOK" | "INSTAGRAM";
const META_LABEL = { FACEBOOK: "Facebook", INSTAGRAM: "Instagram" } as const;

/**
 * The saved Facebook Page or Instagram account, ready to use. An Instagram token from the older Instagram Login
 * is renewed for another 60 days when it has under a week left, so it does not run out while in use.
 */
async function metaAccount(workspaceId: string, platform: MetaPlatform) {
  const label = META_LABEL[platform];
  const reconnect = `${label} needs you to connect again. Go to Accounts and click Reconnect next to ${label}.`;
  const account = await prisma.integration.findFirst({ where: { workspaceId, platform, isConnected: true } });
  if (!account) throw new Error(`Connect ${label} in Accounts first.`);
  if (!account.accountId) throw new Error(reconnect);
  let token: string;
  try {
    token = unseal(account.accessToken, workspaceId);
  } catch {
    throw new Error(reconnect);
  }
  const unified = platform === "INSTAGRAM" && instagramUnified();
  // A Page token does not expire; tokenExpiresAt on Facebook is for ads.
  if (platform === "INSTAGRAM" && account.tokenExpiresAt) {
    const left = account.tokenExpiresAt.getTime() - Date.now();
    if (left <= 0) throw new Error(reconnect);
    if (!unified && left < 7 * 86_400_000 && Date.now() - account.updatedAt.getTime() > 86_400_000) {
      const fresh = await refreshInstagramToken(token).catch(() => null);
      if (fresh) {
        token = fresh.access_token;
        await prisma.integration.update({ where: { id: account.id }, data: { accessToken: seal(token, workspaceId), tokenExpiresAt: new Date(Date.now() + fresh.expires_in * 1000) } });
      }
    }
  }
  return { token, accountId: account.accountId, name: account.accountName ?? label, base: igBase(unified), reconnect };
}

/** Meta's refusals, in words that say what to do. */
function metaError(error: unknown, platform: MetaPlatform, reconnect: string): never {
  if (error instanceof MetaAuthError) throw new Error(reconnect);
  if (error instanceof MetaAccessError) {
    const need = platform === "FACEBOOK" ? "post to the Page (pages_manage_posts)" : "publish (instagram_content_publish)";
    throw new Error(`Meta has not allowed this app to ${need}. Reconnect ${META_LABEL[platform]} in Accounts and keep every permission ticked. Meta said: ${(error as Error).message}`);
  }
  throw error;
}

/** Posts an approved Facebook or Instagram post to the connected Page or account, with its picture or slides, and marks it as posted. */
export async function postNowToMeta(postId: string) {
  return run(async (workspaceId) => {
    const post = await prisma.post.findFirst({ where: { id: postId, workspaceId } });
    if (!post) throw new Error("That is no longer here. Refresh the page.");
    if (post.platform !== "FACEBOOK" && post.platform !== "INSTAGRAM") throw new Error("This post is not for Facebook or Instagram.");
    const platform = post.platform;
    const label = META_LABEL[platform];
    const detail = (post.detail as PostDetail | null) ?? {};
    const count = post.format === "CAROUSEL" ? (detail.slides?.length ?? 0) + 1 : 1;
    const text = [post.bodyText, detail.hashtags?.join(" ")].filter(Boolean).join("\n\n");

    // Checked before anything is claimed, so the post stays as it is.
    if (platform === "INSTAGRAM") {
      if (!publicImagesReachable()) throw new Error("Instagram has to download the pictures from the live site, so post from www.thinkuntapd.com rather than this computer.");
      if (text.length > IG_CAPTION_MAX) throw new Error(`Instagram captions stop at ${IG_CAPTION_MAX} characters; this one has ${text.length}. Shorten it in Edit.`);
      const tags = text.match(/#[\p{L}\p{N}_]+/gu)?.length ?? 0;
      if (tags > IG_HASHTAG_MAX) throw new Error(`Instagram allows ${IG_HASHTAG_MAX} hashtags; this caption has ${tags}. Remove some in Edit.`);
      if (count > IG_CAROUSEL_MAX) throw new Error(`Instagram carousels hold ${IG_CAROUSEL_MAX} slides; this one has ${count}. Remove some in Edit.`);
    }
    const account = await metaAccount(workspaceId, platform);

    // Claimed first, so a second click cannot post it twice.
    const claimed = await prisma.post.updateMany({ where: { id: postId, workspaceId, status: "APPROVED" }, data: { status: "PUBLISHED", publishedAt: new Date() } });
    if (!claimed.count) throw new Error(post.status === "PUBLISHED" ? "This post is already out." : "Approve the post first.");
    try {
      const out = platform === "FACEBOOK"
        ? await postToFacebookPage(account.accountId, account.token, {
            text,
            images: await Promise.all(Array.from({ length: count }, async (_, n) => Buffer.from(await (await renderPostCreative(post, workspaceId, n)).arrayBuffer()))),
          })
        : await postToInstagram(account.base, account.accountId, account.token, { caption: text, imageUrls: Array.from({ length: count }, (_, n) => publicImageUrl(post.id, n)) });
      await prisma.post.update({ where: { id: postId }, data: { publishedPostUrl: out.url, detail: toJson({ ...detail, remoteId: out.id }) } });
      return `Posted to ${label} as ${account.name}`;
    } catch (error) {
      await prisma.post.update({ where: { id: postId }, data: { status: "APPROVED", publishedAt: null } });
      metaError(error, platform, account.reconnect);
    }
  });
}

/** Reads fresh numbers from Facebook or Instagram for one post posted from here, or for all of them from the last 90 days. */
export async function refreshMetaStats(platform: MetaPlatform, postId?: string) {
  return run(async (workspaceId) => {
    const p = z.enum(["FACEBOOK", "INSTAGRAM"]).parse(platform);
    const label = META_LABEL[p];
    const account = await metaAccount(workspaceId, p);
    const posts = await prisma.post.findMany({
      where: { workspaceId, platform: p, status: "PUBLISHED", ...(postId ? { id: postId } : { publishedAt: { gte: new Date(Date.now() - 90 * 86_400_000) } }) },
      select: { id: true, detail: true },
      take: 40,
    });
    let updated = 0;
    for (const post of posts) {
      const remoteId = (post.detail as PostDetail | null)?.remoteId;
      if (!remoteId) continue;
      try {
        const numbers = p === "FACEBOOK" ? await facebookPostStats(remoteId, account.token) : await instagramPostStats(account.base, remoteId, account.token);
        const stats: PostStats = { ...numbers, source: p === "FACEBOOK" ? "facebook" : "instagram", updatedAt: new Date().toISOString() };
        await prisma.post.update({ where: { id: post.id }, data: { analytics: toJson(stats) } });
        updated++;
      } catch (error) {
        metaError(error, p, account.reconnect);
      }
    }
    if (!updated) return `No ${label} posts sent from here to update yet. Type the numbers in for posts made by hand.`;
    return `Updated ${updated} ${updated === 1 ? "post" : "posts"} from ${label}`;
  });
}

const count = z.union([z.literal("").transform(() => undefined), z.coerce.number({ error: "Numbers only, like 1200" }).int("Whole numbers only").min(0).max(1_000_000_000)]).optional();

/** Numbers typed in from the platform. An empty box clears that number. */
export async function savePostStats(postId: string, form: FormData) {
  return run(async (workspaceId) => {
    const d = z.object({ views: count, likes: count, comments: count, reposts: count }).parse(Object.fromEntries(form));
    const post = await prisma.post.findFirst({ where: { id: postId, workspaceId }, select: { status: true } });
    if (!post) throw new Error("That is no longer here. Refresh the page.");
    if (post.status !== "PUBLISHED") throw new Error("Mark the post as posted first.");
    const stats: PostStats = { ...Object.fromEntries(Object.entries(d).filter(([, v]) => v !== undefined)), source: "manual", updatedAt: new Date().toISOString() };
    await prisma.post.update({ where: { id: postId }, data: { analytics: toJson(stats) } });
    return "Numbers saved";
  });
}

/** Reads fresh numbers from LinkedIn for one post, or for every LinkedIn post out in the last 90 days. */
export async function refreshLinkedInStats(postId?: string) {
  return run(async (workspaceId) => {
    if (!linkedInStatsEnabled()) throw new Error("LinkedIn has not opened post numbers to this app yet. Type them in for now.");
    const account = await prisma.integration.findFirst({ where: { workspaceId, platform: "LINKEDIN", isConnected: true } });
    if (!account) throw new Error("Connect LinkedIn in Accounts first.");
    const reconnect = "Connect LinkedIn again in Accounts, so it can share post numbers.";
    let token: string;
    try {
      token = unseal(account.accessToken, workspaceId);
    } catch {
      throw new Error(reconnect);
    }
    const posts = await prisma.post.findMany({
      where: { workspaceId, platform: "LINKEDIN", status: "PUBLISHED", publishedPostUrl: { not: null }, ...(postId ? { id: postId } : { publishedAt: { gte: new Date(Date.now() - 90 * 86_400_000) } }) },
      select: { id: true, publishedPostUrl: true },
      take: 40,
    });
    let updated = 0;
    for (const post of posts) {
      const urn = linkedInUrn(post.publishedPostUrl);
      if (!urn) continue;
      try {
        const numbers = await fetchLinkedInStats(token, urn);
        if (!Object.keys(numbers).length) continue;
        const stats: PostStats = { ...numbers, source: "linkedin", updatedAt: new Date().toISOString() };
        await prisma.post.update({ where: { id: post.id }, data: { analytics: toJson(stats) } });
        updated++;
      } catch (error) {
        if (error instanceof LinkedInAuthError || error instanceof LinkedInAccessError) throw new Error(reconnect);
        throw error;
      }
    }
    if (!posts.length) return "No LinkedIn posts to update yet";
    return updated ? `Updated ${updated} ${updated === 1 ? "post" : "posts"}` : "LinkedIn has no numbers for these posts yet. Try again in a few hours.";
  });
}

export async function deletePost(postId: string): Promise<Result> {
  const result = await run(async (workspaceId) => must((await prisma.post.deleteMany({ where: { id: postId, workspaceId } })).count));
  if (result.ok) redirect("/app/calendar");
  return result;
}

// ---- Tasks ----

export async function toggleTask(taskId: string, done: boolean) {
  return run(async (workspaceId) => must((await prisma.task.updateMany({ where: { id: taskId, workspaceId }, data: { doneAt: done ? new Date() : null } })).count));
}
export async function addTask(form: FormData) {
  return run(async (workspaceId) => {
    const d = z.object({ title: line(), area: line(30), week: z.coerce.number().int().min(1).max(4) }).parse(Object.fromEntries(form));
    await prisma.task.create({ data: { workspaceId, ...d } });
  });
}
export async function deleteTask(taskId: string) {
  return run(async (workspaceId) => must((await prisma.task.deleteMany({ where: { id: taskId, workspaceId } })).count));
}

// ---- Campaigns and ads ----

export async function createCampaign(form: FormData) {
  return run(async (workspaceId) => {
    const d = z.object({ title: line(120), goal: line(200), idea: optional(400), budget: whole, start: day, end: day }).parse(Object.fromEntries(form));
    if (d.end < d.start) throw new Error("The end date comes before the start date");
    const tz = await getTimeZone();
    await prisma.campaign.create({ data: { workspaceId, title: d.title, goal: d.goal, idea: d.idea, budget: d.budget, status: "active", startDate: zoned(d.start, "00:00", tz), endDate: zoned(d.end, "23:59", tz) } });
  });
}
export async function setCampaign(campaignId: string, data: { status?: string; budget?: string }) {
  return run(async (workspaceId) => {
    const d = z.object({ status: z.enum(["active", "done"]).optional(), budget: whole }).parse(data);
    must((await prisma.campaign.updateMany({ where: { id: campaignId, workspaceId }, data: { status: d.status, ...(d.budget !== undefined ? { budget: d.budget } : {}) } })).count);
  });
}
export async function makeAds(campaignId: string, offer: string) {
  return run(async (workspaceId) => {
    const text = z.string().trim().min(5, "Say what you want to advertise").max(400).parse(offer);
    must(await prisma.campaign.count({ where: { id: campaignId, workspaceId } }));
    const { brief, answers, avoid, market } = await context(workspaceId);
    const ads = await writeAds({ brief, answers, offer: text, avoid, market });
    await prisma.campaign.update({ where: { id: campaignId }, data: { ads: toJson({ ...ads, offer: text }) } });
  });
}

// ---- Leads and forms ----

const leadFields = { name: line(120), email: z.union([z.literal("").transform(() => null), z.email("Check the email address")]).nullish(), phone: optional(40), company: optional(120), message: optional(2000) };

export async function addLead(form: FormData) {
  return run(async (workspaceId) => {
    const d = z.object({ ...leadFields, source: optional(80), value: whole }).parse(Object.fromEntries(form));
    await prisma.lead.create({ data: { workspaceId, ...d, source: d.source ?? "Added by hand" } });
  });
}
export async function updateLead(leadId: string, data: { stage?: string; value?: string; notes?: string; followUp?: string }) {
  return run(async (workspaceId) => {
    const d = z.object({ stage: z.enum(["NEW", "CONTACTED", "QUALIFIED", "WON", "LOST"]).optional(), value: whole, notes: z.string().max(4000).optional(), followUp: z.union([z.literal(""), day]).optional() }).parse(data);
    const followUpAt = d.followUp === undefined ? undefined : d.followUp ? zoned(d.followUp, "09:00", await getTimeZone()) : null;
    must((await prisma.lead.updateMany({ where: { id: leadId, workspaceId }, data: { stage: d.stage, notes: d.notes, followUpAt, ...(d.value !== undefined ? { value: d.value } : {}) } })).count);
  });
}
export async function deleteLead(leadId: string) {
  return run(async (workspaceId) => must((await prisma.lead.deleteMany({ where: { id: leadId, workspaceId } })).count));
}

const code = (n: number) => randomBytes(n).toString("base64url").replace(/[-_]/g, "x").toLowerCase();

export async function createForm(form: FormData) {
  return run(async (workspaceId) => {
    const d = z.object({ title: line(100), intro: line(500), question: optional(160), button: optional(30), assetId: optional(64) }).parse(Object.fromEntries(form));
    const asset = await ownAsset(workspaceId, d.assetId);
    const base = d.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || "hello";
    await prisma.leadForm.create({ data: { workspaceId, slug: `${base}-${code(4)}`, title: d.title, intro: d.intro, question: d.question, button: d.button ?? "Send", assetId: asset?.id } });
  });
}
export async function setFormLive(formId: string, isLive: boolean) {
  return run(async (workspaceId) => must((await prisma.leadForm.updateMany({ where: { id: formId, workspaceId }, data: { isLive: !!isLive } })).count));
}

/** Public: anyone can send the form, so nothing here trusts the caller. */
export async function submitLead(slug: string, via: string | null, _: Result | null, form: FormData): Promise<Result> {
  if (form.get("website_confirm")) return { ok: true }; // Hidden field only bots fill in.
  const parsed = z.object({ ...leadFields, email: z.email("Check the email address"), answer: optional(1000) }).safeParse(Object.fromEntries(form));
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form" };
  const { answer, ...d } = parsed.data;
  const target = await prisma.leadForm.findFirst({ where: { slug: String(slug), isLive: true } });
  if (!target) return { ok: false, error: "This form is closed." };
  const minuteAgo = new Date(Date.now() - 60_000);
  const recent = await prisma.lead.findMany({ where: { formId: target.id, createdAt: { gt: minuteAgo } }, select: { email: true } });
  if (recent.some((r) => r.email === d.email)) return { ok: true, message: target.thanks }; // A double tap on the button.
  if (recent.length >= 20) return { ok: false, error: "Too many messages at once. Try again in a minute." };
  const link = via ? await prisma.trackedLink.findFirst({ where: { code: String(via), workspaceId: target.workspaceId } }) : null;
  await prisma.lead.create({
    data: { workspaceId: target.workspaceId, formId: target.id, linkId: link?.id, ...d, message: [answer && target.question ? `${target.question}\n${answer}` : "", d.message ?? ""].filter(Boolean).join("\n\n") || null, source: link ? link.label : `Form: ${target.title}` },
  });
  return { ok: true, message: target.thanks };
}

// ---- Links ----

export async function createLink(form: FormData) {
  return run(async (workspaceId) => {
    const d = z.object({ label: line(80), url: line(600), source: line(40), medium: line(40), campaign: optional(60) }).parse(Object.fromEntries(form));
    let url: URL;
    try {
      url = /^https?:\/\//.test(d.url) ? new URL(d.url) : new URL(normaliseUrl(d.url));
    } catch {
      throw new Error("Check the web address");
    }
    const slug = (s: string) => s.toLowerCase().trim().replace(/\s+/g, "-");
    url.searchParams.set("utm_source", slug(d.source));
    url.searchParams.set("utm_medium", slug(d.medium));
    if (d.campaign) url.searchParams.set("utm_campaign", slug(d.campaign));
    await prisma.trackedLink.create({ data: { workspaceId, code: code(5), label: d.label, destination: url.href, source: d.source, medium: d.medium, campaign: d.campaign } });
  });
}
export async function deleteLink(linkId: string) {
  return run(async (workspaceId) => must((await prisma.trackedLink.deleteMany({ where: { id: linkId, workspaceId } })).count));
}

// ---- Competitors and site check ----

async function readSite(address: string, count: number) {
  let home: ParsedPage;
  try {
    home = await readPage(address);
  } catch {
    throw new Error(`We could not open ${new URL(address).hostname}. It may be blocking automatic visits.`);
  }
  const rest = await Promise.all(pickPages(home.links, home.page.url, count).map((l) => readPage(l).catch(() => null)));
  return { home, others: rest.filter((p): p is ParsedPage => !!p && p.page.path !== home.page.path) };
}

export async function addCompetitor(form: FormData) {
  return run(async (workspaceId) => {
    const raw = line(300).parse(form.get("url"));
    let url: string;
    try {
      url = normaliseUrl(raw);
    } catch {
      throw new Error("Check the web address");
    }
    if ((await prisma.competitor.count({ where: { workspaceId } })) >= 8) throw new Error("Eight competitors is the limit. Remove one first.");
    const { brief } = await context(workspaceId);
    const { home, others } = await readSite(url, 2);
    const read = await readCompetitor({ us: brief, url, pages: [home, ...others].map((p) => p.page) });
    const name = new URL(home.page.url).hostname.replace(/^www\./, "");
    await prisma.competitor.upsert({ where: { workspaceId_url: { workspaceId, url } }, create: { workspaceId, url, name, read: toJson(read), checkedAt: new Date() }, update: { read: toJson(read), checkedAt: new Date() } });
  });
}
export async function removeCompetitor(competitorId: string) {
  return run(async (workspaceId) => must((await prisma.competitor.deleteMany({ where: { id: competitorId, workspaceId } })).count));
}

export async function runAudit() {
  return run(async (workspaceId) => {
    const w = await prisma.workspace.findUniqueOrThrow({ where: { id: workspaceId }, select: { websiteUrl: true } });
    if (!w.websiteUrl) throw new Error("Add your website first, in Brand.");
    const { home, others } = await readSite(w.websiteUrl, 6);
    const audit = await auditSite(home, others);
    await prisma.siteAudit.create({ data: { workspaceId, score: audit.score, findings: toJson(audit.findings), pages: toJson([home, ...others].map(({ page }) => ({ ...page, text: undefined }))) } });
  });
}

// ---- Audits ----

const auditAddress = (raw: unknown, fallback: string | null) => {
  const given = typeof raw === "string" ? raw.trim() : "";
  if (!given && !fallback) throw new Error("Type the website to check.");
  try {
    return normaliseUrl(given || fallback!);
  } catch {
    throw new Error("That does not look like a website address.");
  }
};

/** Runs an audit and opens its report. The redirect sits outside run(), which would treat it as an error. */
async function startReport(work: (workspaceId: string) => Promise<string>): Promise<Result> {
  let id = "";
  const result = await run(async (workspaceId) => {
    const recent = await prisma.report.count({ where: { workspaceId, createdAt: { gt: new Date(Date.now() - 3_600_000) } } });
    if (recent >= 20) throw new Error("That is 20 audits this hour. Try again a little later.");
    id = await work(workspaceId);
  });
  if (result.ok && id) redirect(`/app/audits/${id}`);
  return result;
}

export async function startSeoAudit(form: FormData) {
  return startReport(async (workspaceId) => {
    const w = await prisma.workspace.findUniqueOrThrow({ where: { id: workspaceId }, select: { websiteUrl: true, brandKit: { select: { businessName: true } } } });
    const address = auditAddress(form.get("website"), w.websiteUrl);
    const own = !!w.websiteUrl && new URL(address).host.replace(/^www\./, "") === new URL(normaliseUrl(w.websiteUrl)).host.replace(/^www\./, "");
    const report = await runSeoAudit(address, own ? w.brandKit?.businessName : undefined);
    const saved = await withDbRetry(() =>
      prisma.report.create({ data: { workspaceId, kind: "seo", target: report.host, score: report.score, data: toJson(report) }, select: { id: true } }),
    );
    return saved.id;
  });
}

export async function startBrandAudit(form: FormData) {
  return startReport(async (workspaceId) => {
    const brain = await buildBrandBrain(workspaceId);
    const address = auditAddress(form.get("website"), brain.websiteUrl);
    const rawHandle = String(form.get("instagram") ?? "").trim();
    const handle = rawHandle ? instagramHandle(rawHandle) : "";
    let instagram: { handle: string; base: string; ownId: string; token: string } | null = null;
    let instagramNote: string | undefined;
    if (handle) {
      if (!instagramUnified()) instagramNote = "Reading Instagram needs Instagram connected through Facebook. Reconnect Instagram in Accounts.";
      else {
        const account = await metaAccount(workspaceId, "INSTAGRAM").catch((e: Error) => { instagramNote = e.message; return null; });
        if (account) instagram = { handle, base: account.base, ownId: account.accountId, token: account.token };
      }
    }
    const own = !!brain.websiteUrl && new URL(address).host.replace(/^www\./, "") === new URL(normaliseUrl(brain.websiteUrl)).host.replace(/^www\./, "");
    const report = await runBrandAudit(address, {
      businessName: own ? brain.brandKit?.businessName : undefined,
      tz: await getTimeZone(),
      instagram,
      instagramNote,
      brainContext: own
        ? {
            archetype: brain.profile.archetype,
            ticketSize: brain.profile.ticketSize,
            salesMotion: brain.profile.salesMotion,
            objection: brain.answers?.objection,
            competitors: brain.competitors
              .filter((c) => c.read)
              .map((c) => ({ name: c.name, says: c.read!.says, gaps: c.read!.gaps })),
          }
        : undefined,
    });
    const saved = await withDbRetry(() =>
      prisma.report.create({ data: { workspaceId, kind: "brand", target: [report.host, report.instagram && `@${report.instagram}`].filter(Boolean).join(" · "), score: report.score, data: toJson(report) }, select: { id: true } }),
    );
    return saved.id;
  });
}

export async function startSocialAudit(form: FormData) {
  return startReport(async (workspaceId) => {
    const brain = await buildBrandBrain(workspaceId);
    const instagramRaw = String(form.get("instagram") ?? brain.profile.socialHandles.instagram ?? "").trim();
    const linkedinRaw = String(form.get("linkedin") ?? brain.profile.socialHandles.linkedin ?? "").trim();
    const youtubeRaw = String(form.get("youtube") ?? brain.profile.socialHandles.youtube ?? "").trim();
    const twitterRaw = String(form.get("twitter") ?? brain.profile.socialHandles.twitter ?? "").trim();
    const facebookRaw = String(form.get("facebook") ?? brain.profile.socialHandles.facebook ?? "").trim();
    const snapshotNotes = String(form.get("snapshotNotes") ?? "").trim().slice(0, 3500) || undefined;

    const shotFiles = [...form.getAll("screenshots"), ...form.getAll("screenshot")].filter(
      (f): f is File => f instanceof File && f.size > 0,
    ).slice(0, 6);
    const screenshots: Buffer[] = [];
    for (const file of shotFiles) {
      const ready = await prepareImage(Buffer.from(await file.arrayBuffer()), false).catch(() => null);
      if (ready) screenshots.push(ready.data);
    }

    const csvFile = form.get("analyticsFile");
    const analyticsExport = csvFile instanceof File && csvFile.size > 0
      ? await parseAnalyticsExport(csvFile).catch(() => null)
      : null;

    const connectedCount = await prisma.integration.count({
      where: { workspaceId, isConnected: true, platform: { in: ["INSTAGRAM", "FACEBOOK", "LINKEDIN", "YOUTUBE", "TWITTER"] } },
    });

    if (
      !connectedCount &&
      !instagramRaw &&
      !linkedinRaw &&
      !youtubeRaw &&
      !twitterRaw &&
      !facebookRaw &&
      !snapshotNotes &&
      !screenshots.length &&
      !analyticsExport
    ) {
      throw new Error("Connect Instagram/Facebook/LinkedIn in Accounts, or add a handle, screenshot, or CSV export to audit.");
    }

    const host = brain.websiteUrl ? new URL(normaliseUrl(brain.websiteUrl)).host : brain.name;
    const report = await runSocialAudit({
      workspaceId,
      brandName: brain.name,
      host,
      websiteUrl: brain.websiteUrl,
      websiteOneLine: brain.brandKit?.elevatorPitch || brain.brief?.oneLine,
      websiteSocialLinks: brain.scan?.socials ?? [],
      profile: {
        archetype: brain.profile.archetype,
        ticketSize: brain.profile.ticketSize,
        salesMotion: brain.profile.salesMotion,
        geography: brain.profile.geography,
        differentiator: brain.profile.differentiator,
        elevatorPitch: brain.brandKit?.elevatorPitch || brain.brief?.oneLine,
        audience: brain.brandKit?.targetAudience || brain.brief?.audience,
      },
      handles: {
        instagram: instagramRaw || undefined,
        linkedin: linkedinRaw || undefined,
        youtube: youtubeRaw || undefined,
        twitter: twitterRaw || undefined,
        facebook: facebookRaw || undefined,
      },
      snapshotNotes,
      screenshots,
      analyticsExport,
      competitors: brain.competitors.map((c) => ({ name: c.name, url: c.url, says: c.read?.says, gaps: c.read?.gaps })),
      tz: await getTimeZone(),
    });
    const target = report.platforms.map((p) => p.handle).filter(Boolean).slice(0, 3).join(" · ") || host;
    const saved = await withDbRetry(() =>
      prisma.report.create({ data: { workspaceId, kind: "social", target, score: report.score, data: toJson(report) }, select: { id: true } }),
    );
    return saved.id;
  });
}

export async function startBranchAudit(form: FormData) {
  return startReport(async (workspaceId) => {
    const brain = await buildBrandBrain(workspaceId);
    const adHocName = String(form.get("name") ?? "").trim();
    const adHocCity = String(form.get("city") ?? "").trim();
    if (adHocName && adHocCity) {
      const pageRaw = String(form.get("pageUrl") ?? "").trim();
      const pageUrl = pageRaw ? normaliseUrl(pageRaw) : null;
      const gbpRaw = String(form.get("gbpUrl") ?? "").trim();
      const gbpUrl = gbpRaw ? normaliseUrl(gbpRaw) : null;
      const ratingRaw = Number(form.get("rating") ?? "");
      const countRaw = Number(form.get("reviewCount") ?? "");
      await prisma.branch.create({
        data: {
          workspaceId,
          name: adHocName.slice(0, 120),
          city: adHocCity.slice(0, 80),
          address: optional(250).parse(form.get("address")) ?? null,
          phone: optional(40).parse(form.get("phone")) ?? null,
          pageUrl,
          gbpUrl,
          rating: Number.isFinite(ratingRaw) && ratingRaw > 0 && ratingRaw <= 5 ? ratingRaw : null,
          reviewCount: Number.isFinite(countRaw) && countRaw >= 0 ? Math.round(countRaw) : null,
          reviewNotes: optional(1500).parse(form.get("reviewNotes")) ?? null,
        },
      });
    }

    const branches = await prisma.branch.findMany({ where: { workspaceId }, orderBy: { createdAt: "asc" } });
    if (!branches.length) {
      throw new Error("Add at least one branch or location (name and city) to run a Branch Audit.");
    }
    const host = brain.websiteUrl ? new URL(normaliseUrl(brain.websiteUrl)).host : brain.name;
    const report = await runBranchAudit({
      brandName: brain.name,
      host,
      websiteUrl: brain.websiteUrl,
      branches,
    });
    await withDbRetry(async () => {
      for (const item of report.branches) {
        if (!item.id) continue;
        await prisma.branch.update({
          where: { id: item.id },
          data: { score: item.score, lastAudit: toJson(item), auditedAt: new Date() },
        });
      }
    });
    const target = branches.length === 1 ? `${branches[0].name} (${branches[0].city})` : `${branches.length} branches · ${host}`;
    const saved = await withDbRetry(() =>
      prisma.report.create({ data: { workspaceId, kind: "branch", target, score: report.score, data: toJson(report) }, select: { id: true } }),
    );
    return saved.id;
  });
}

export async function applyReportFixesToTasks(reportId: string) {
  return run(async (workspaceId) => {
    const report = await prisma.report.findFirst({ where: { id: id.parse(reportId), workspaceId } });
    if (!report) throw new Error("Report not found.");
    const data = report.data as unknown as AnyReport;
    const areaFor = report.kind === "seo" ? "site" : report.kind === "branch" ? "branch" : report.kind === "social" ? "content" : "brand";
    const open = new Set((await prisma.task.findMany({ where: { workspaceId, doneAt: null }, select: { title: true } })).map((t) => t.title));
    const toAdd = data.topFixes.filter((f) => !open.has(f.title)).slice(0, 5);
    if (!toAdd.length) return "Top fixes are already in your tasks.";
    await prisma.task.createMany({
      data: toAdd.map((f) => ({
        workspaceId,
        title: f.title.slice(0, 200),
        why: `${f.why} ${f.how}`.slice(0, 800),
        area: areaFor,
        week: 1,
        minutes: 30,
      })),
    });
    return `${toAdd.length} fixes added to Week 1 tasks`;
  });
}

export async function applySocialSprintToCalendar(reportId: string) {
  return run(async (workspaceId) => {
    const report = await prisma.report.findFirst({ where: { id: id.parse(reportId), workspaceId, kind: "social" } });
    if (!report) throw new Error("Social report not found.");
    const data = report.data as unknown as SocialReport;
    if (!data.sprint14Days?.length) throw new Error("This report has no sprint items.");
    const brain = await buildBrandBrain(workspaceId);
    const brief = brain.brief ?? {
      name: brain.name,
      oneLine: brain.brandKit?.elevatorPitch || brain.name,
      sells: [],
      audience: brain.brandKit?.targetAudience || "Ideal customers",
      voice: { words: ["direct", "clear", "credible"], sample: "" },
      proof: [],
      gaps: [],
      questions: [],
    };
    const tz = await getTimeZone();
    const start = addDays(dayKey(new Date(), tz), 1);
    const market = marketRules(brain.preferences);
    const avoid = brain.preferences?.avoidWords ?? [];
    const pictures = await prisma.mediaAsset.findMany({ where: { brandKit: { workspaceId }, archived: false, data: { not: null } }, select: { id: true, description: true, name: true }, take: 6 });

    let created = 0;
    for (let i = 0; i < Math.min(6, data.sprint14Days.length); i++) {
      const s = data.sprint14Days[i];
      const rawPlat = s.platform.toUpperCase();
      const platform = rawPlat.includes("LINKEDIN") ? "LINKEDIN" : rawPlat.includes("TWITTER") || rawPlat === "X" ? "TWITTER" : rawPlat.includes("FACEBOOK") ? "FACEBOOK" : "INSTAGRAM";
      const format = /CAROUSEL/i.test(s.format) ? "CAROUSEL" : "STILL_IMAGE";
      const pic = pictures[i % Math.max(1, pictures.length)];
      const idea: PostIdea = {
        platform,
        format,
        angle: s.hook,
        pillar: s.pillar,
        proof: (i % Math.max(1, brief.proof.length)) + 1,
        picture: pic ? 1 : 0,
        layout: pic ? "band" : "type",
        fromAnswer: "",
        day: i * 2,
        opening: i,
      };
      const copy = await writePost({ brief, answers: brain.answers, idea, bigIdea: brain.strategy?.positioning.statement || brief.oneLine, shows: pic?.description || pic?.name, avoid, market, siteText: brain.scan?.text ?? "" });
      await prisma.post.create({
        data: {
          workspaceId,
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
      created++;
    }
    return `${created} posts drafted in Calendar`;
  });
}

export async function deleteReport(reportId: string) {
  const result = await run(async (workspaceId) => must((await prisma.report.deleteMany({ where: { id: id.parse(reportId), workspaceId } })).count));
  if (result.ok) redirect("/app/audits");
  return result;
}

/** "Let's rework your brand": the request is kept on the report and sent to the Untapd team. */
export async function requestRework(reportId: string, form: FormData) {
  return run(async (workspaceId) => {
    const d = z.object({ name: line(120), contact: line(200), note: optional(1500) }).parse(Object.fromEntries(form));
    const report = await prisma.report.findFirst({ where: { id: id.parse(reportId), workspaceId }, select: { id: true, kind: true, target: true, score: true, data: true } });
    if (!report) throw new Error("That report is no longer here. Refresh the page.");
    const data = report.data as unknown as AnyReport;
    if (data.contactedAt && Date.now() - new Date(data.contactedAt).getTime() < 86_400_000) return "We already have your request. We will be in touch within a day.";
    const to = process.env.UNTAPD_CONTACT_EMAIL;
    if (to && serviceReady()) {
      const fixes = data.topFixes.slice(0, 5).map((f) => `- ${f.title}`).join("\n");
      await service("/emails", {
        method: "POST", key: `rework-${report.id}-${new Date().toISOString().slice(0, 10)}`,
        body: {
          from: process.env.UNTAPD_FROM_EMAIL || "Untapd <onboarding@resend.dev>", to: [to],
          subject: `Rework request: ${report.target} (${report.kind} audit, ${report.score}/100)`,
          text: `${d.name} asked us to rework their brand.\n\nContact: ${d.contact}\nReport: ${(process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/$/, "")}/app/audits/${report.id}\n\n${d.note ?? ""}\n\nTop fixes:\n${fixes}`,
        },
      }).catch((e) => console.error("Rework email failed", e));
    } else console.warn("Rework request saved but not emailed: set UNTAPD_CONTACT_EMAIL and RESEND_API_KEY", report.id);
    await prisma.report.update({ where: { id: report.id }, data: { data: toJson({ ...data, contactedAt: new Date().toISOString(), contact: { name: d.name, contact: d.contact, note: d.note } }) } });
    return "Thank you. Our team will be in touch within a day.";
  });
}

/** Saves chosen Instagram posts, at full size, into the Brand kit so they can be used in creatives. */
export async function saveInstagramPictures(reportId: string, postIds: string[]) {
  return run(async (workspaceId) => {
    const ids = z.array(z.string().regex(/^\d{5,30}$/)).min(1, "Choose a picture first").max(12).parse(postIds);
    const report = await prisma.report.findFirst({ where: { id: id.parse(reportId), workspaceId, kind: "brand" }, select: { data: true } });
    const data = report?.data as unknown as BrandReport | undefined;
    if (!data?.social) throw new Error("This report has no Instagram posts.");
    const kit = await prisma.brandKit.findUnique({ where: { workspaceId }, select: { id: true } });
    if (!kit) throw new Error("Set up your brand first.");
    const account = await metaAccount(workspaceId, "INSTAGRAM");
    // Instagram's picture links expire, so fresh ones are read now.
    const fresh = await discoverInstagram(account.base, account.accountId, account.token, data.social.username, 50);
    let saved = 0;
    for (const m of fresh.media?.data ?? []) {
      if (!ids.includes(m.id)) continue;
      const src = m.media_type === "VIDEO" ? m.thumbnail_url : m.media_url ?? m.thumbnail_url;
      if (!src || (await prisma.mediaAsset.findFirst({ where: { brandKitId: kit.id, url: m.permalink }, select: { id: true } }))) continue;
      const res = await fetch(src, { signal: AbortSignal.timeout(15_000) }).catch(() => null);
      const ready = res?.ok ? await prepareImage(Buffer.from(await res.arrayBuffer()), false).catch(() => null) : null;
      if (!ready) continue;
      const caption = (m.caption ?? "").split("\n")[0].slice(0, 100);
      await prisma.mediaAsset.create({ data: { brandKitId: kit.id, name: caption || `@${data.social.username} post`, url: m.permalink, fileType: "image/jpeg", tag: "instagram", data: new Uint8Array(ready.data), width: ready.width, height: ready.height, foundOn: m.permalink, description: caption || null } });
      saved++;
    }
    if (!saved) throw new Error("Those pictures are already in your Brand kit, or Instagram did not send them.");
    return saved === 1 ? "1 picture saved to your Brand kit" : `${saved} pictures saved to your Brand kit`;
  });
}

// ---- Numbers ----

export async function saveMetric(form: FormData) {
  return run(async (workspaceId) => {
    const d = z.object({ date: day, channel: line(40), reach: whole, engagements: whole, spend: whole }).parse(Object.fromEntries(form));
    const date = new Date(`${d.date}T00:00:00Z`);
    const values = { reach: d.reach ?? null, engagements: d.engagements ?? null, spend: d.spend ?? null };
    await prisma.metricEntry.upsert({ where: { workspaceId_date_channel: { workspaceId, date, channel: d.channel } }, create: { workspaceId, date, channel: d.channel, ...values }, update: values });
  });
}
export async function deleteMetric(metricId: string) {
  return run(async (workspaceId) => must((await prisma.metricEntry.deleteMany({ where: { id: metricId, workspaceId } })).count));
}

// ---- Brand ----

const hex = z.string().regex(/^#[0-9a-f]{6}$/i, "Colours look like #1a2b3c");

export async function saveBrand(input: { name: string; oneLine: string; audience: string; website: string; palette: string[]; font: string }) {
  return run(async (workspaceId) => {
    const d = z.object({ name: line(120), oneLine: line(400), audience: z.string().trim().max(400), website: z.string().trim().max(300), palette: z.array(hex).min(1).max(6), font: z.string().trim().max(40) }).parse(input);
    const website = d.website ? normaliseUrl(d.website) : null;
    const w = await prisma.workspace.findUniqueOrThrow({ where: { id: workspaceId }, select: { brief: true } });
    const brief = w.brief ? { ...(w.brief as object), name: d.name, oneLine: d.oneLine, audience: d.audience } : { name: d.name, oneLine: d.oneLine, audience: d.audience, sells: [], voice: { words: [], sample: "" }, proof: [], gaps: [], questions: [] };
    const kit = { businessName: d.name, elevatorPitch: d.oneLine, targetAudience: d.audience, palette: d.palette, primaryColor: d.palette[0], fonts: d.font ? [d.font] : [] };
    await prisma.$transaction([
      prisma.workspace.update({ where: { id: workspaceId }, data: { name: d.name, websiteUrl: website, brief: toJson(brief) } }),
      prisma.brandKit.upsert({ where: { workspaceId }, create: { workspaceId, businessType: "Services", ...kit }, update: kit }),
    ]);
    return "Saved. New colours show the next time a post is edited.";
  });
}

export async function uploadPictures(form: FormData) {
  return run(async (workspaceId) => {
    const files = form.getAll("files").filter((f): f is File => f instanceof File && f.size > 0).slice(0, 10);
    if (!files.length) throw new Error("Choose a picture first");
    const kit = await prisma.brandKit.findUnique({ where: { workspaceId }, select: { id: true } });
    if (!kit) throw new Error("Save your brand details first");
    for (const file of files) {
      const ready = await prepareImage(Buffer.from(await file.arrayBuffer()), false).catch(() => null);
      if (!ready) throw new Error(`${file.name} is not a picture we can open`);
      const name = file.name.replace(/\.\w+$/, "").slice(0, 100);
      await prisma.mediaAsset.create({ data: { brandKitId: kit.id, name, url: "", fileType: "image/jpeg", tag: "upload", data: new Uint8Array(ready.data), width: ready.width, height: ready.height, description: name } });
    }
    return files.length === 1 ? "Picture added" : `${files.length} pictures added`;
  });
}
export async function setPictureArchived(assetId: string, archived: boolean) {
  return run(async (workspaceId) => must((await prisma.mediaAsset.updateMany({ where: { id: assetId, brandKit: { workspaceId } }, data: { archived: !!archived } })).count));
}

export async function savePreferences(input: { language: string; avoid: string; locations: string }) {
  return run(async (workspaceId) => {
    const split = (s: string) => [...new Set(s.split(/[,\n]/).map((x) => x.trim()).filter(Boolean))].slice(0, 60);
    const d = z.object({ language: line(40), avoid: z.string().max(3000), locations: z.string().max(1000) }).parse(input);
    const data = { language: d.language, avoidWords: split(d.avoid), primaryLocations: split(d.locations) };
    await prisma.contentPreference.upsert({ where: { workspaceId }, create: { workspaceId, ...data }, update: data });
    return "Saved";
  });
}

export async function disconnect(platform: string) {
  return run(async (workspaceId) => must((await prisma.integration.deleteMany({ where: { workspaceId, platform: z.enum(PLATFORMS).parse(platform) } })).count));
}

async function facebookAccount(workspaceId: string) {
  const account = await prisma.integration.findFirst({ where: { workspaceId, platform: "FACEBOOK", isConnected: true }, select: { id: true, details: true } });
  if (!account?.details) throw new Error("Connect Facebook in Accounts first.");
  return { id: account.id, details: account.details as FacebookDetails };
}

/** Posts go to this Page from now on. Its token was saved, sealed, when Facebook was connected. */
export async function chooseFacebookPage(pageId: string) {
  return run(async (workspaceId) => {
    const { id: rowId, details } = await facebookAccount(workspaceId);
    const page = details.pages.find((p) => p.id === id.parse(pageId));
    if (!page) throw new Error("That Page is not part of this sign-in. Connect Facebook again and tick it.");
    await prisma.integration.update({ where: { id: rowId }, data: { accountId: page.id, accountName: page.name, accessToken: page.token } });
    return `Posting to ${page.name}`;
  });
}

/** Ads are made and read in this ad account. */
export async function chooseAdAccount(adAccountId: string) {
  return run(async (workspaceId) => {
    const { id: rowId, details } = await facebookAccount(workspaceId);
    const ad = details.adAccounts.find((a) => a.id === id.parse(adAccountId));
    if (!ad) throw new Error("That ad account is not part of this sign-in. Connect Facebook again and tick it.");
    await prisma.integration.update({ where: { id: rowId }, data: { details: toJson({ ...details, adAccountId: ad.id }) } });
    return `Ads will use ${ad.name}`;
  });
}

export async function starterForm() {
  return run(async (workspaceId) => {
    const { brief } = await context(workspaceId);
    if (await prisma.leadForm.count({ where: { workspaceId } })) return;
    await prisma.leadForm.create({ data: { workspaceId, slug: `${brief.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || "hello"}-${code(4)}`, title: `Talk to ${brief.name}`, intro: brief.oneLine, question: "What are you trying to get done?" } });
  });
}

// ---- Brand Brain, Branches, Brand Strategy, GTM & vCMO ----

export async function saveBrandProfile(input: BrandProfile) {
  return run(async (workspaceId) => {
    const cleanOpt = z.string().trim().max(240).optional().transform((s) => s || undefined);
    const d = z.object({
      archetype: z.enum(ARCHETYPES),
      stage: z.enum(BRAND_STAGES),
      salesMotion: z.enum(SALES_MOTIONS),
      ticketSize: z.string().trim().max(120),
      geography: z.string().trim().max(200),
      monthlyBudget: z.string().trim().max(120),
      bottleneck: z.string().trim().max(400),
      differentiator: z.string().trim().max(400),
      socialHandles: z.object({
        instagram: cleanOpt,
        linkedin: cleanOpt,
        youtube: cleanOpt,
        twitter: cleanOpt,
        facebook: cleanOpt,
      }),
    }).parse(input);
    await prisma.workspace.update({
      where: { id: workspaceId },
      data: { brandProfile: toJson({ ...d, updatedAt: new Date().toISOString() }) },
    });
    return "Brand profile saved. Audits, Brand Strategy, and GTM will tailor to this.";
  });
}

export async function saveBranch(form: FormData) {
  return run(async (workspaceId) => {
    const d = z.object({
      name: line(120),
      city: line(80),
      address: optional(250),
      phone: optional(40),
      pageUrl: optional(300),
      gbpUrl: optional(400),
      instagramHandle: optional(80),
      rating: z.union([z.literal("").transform(() => null), z.coerce.number().min(0).max(5)]).nullish(),
      reviewCount: whole,
      reviewNotes: optional(2000),
    }).parse(Object.fromEntries(form));
    const pageUrl = d.pageUrl ? normaliseUrl(d.pageUrl) : null;
    const gbpUrl = d.gbpUrl ? normaliseUrl(d.gbpUrl) : null;
    await prisma.branch.create({
      data: {
        workspaceId,
        name: d.name,
        city: d.city,
        address: d.address ?? null,
        phone: d.phone ?? null,
        pageUrl,
        gbpUrl,
        instagramHandle: d.instagramHandle ?? null,
        rating: d.rating ?? null,
        reviewCount: d.reviewCount ?? null,
        reviewNotes: d.reviewNotes ?? null,
      },
    });
    return "Branch added";
  });
}

export async function deleteBranch(branchId: string) {
  return run(async (workspaceId) => must((await prisma.branch.deleteMany({ where: { id: id.parse(branchId), workspaceId } })).count));
}

async function ensureFreshSocialIntelligence(workspaceId: string) {
  const dayAgo = new Date(Date.now() - 24 * 3_600_000);
  const recent = await prisma.report.findFirst({
    where: { workspaceId, kind: "social", createdAt: { gte: dayAgo } },
    select: { id: true },
  });
  if (recent) return;
  const [brain, connected] = await Promise.all([
    buildBrandBrain(workspaceId),
    prisma.integration.count({
      where: { workspaceId, isConnected: true, platform: { in: ["INSTAGRAM", "FACEBOOK", "LINKEDIN", "YOUTUBE"] } },
    }),
  ]);
  const h = brain.profile.socialHandles;
  if (!connected && !h.instagram && !h.facebook && !h.linkedin && !h.youtube) return;
  try {
    const host = brain.websiteUrl ? new URL(normaliseUrl(brain.websiteUrl)).host : brain.name;
    const report = await runSocialAudit({
      workspaceId,
      brandName: brain.name,
      host,
      websiteUrl: brain.websiteUrl,
      websiteOneLine: brain.brandKit?.elevatorPitch || brain.brief?.oneLine,
      websiteSocialLinks: brain.scan?.socials ?? [],
      profile: {
        archetype: brain.profile.archetype,
        ticketSize: brain.profile.ticketSize,
        salesMotion: brain.profile.salesMotion,
        geography: brain.profile.geography,
        differentiator: brain.profile.differentiator,
        elevatorPitch: brain.brandKit?.elevatorPitch || brain.brief?.oneLine,
        audience: brain.brandKit?.targetAudience || brain.brief?.audience,
      },
      handles: h,
      competitors: brain.competitors.map((c) => ({ name: c.name, url: c.url, says: c.read?.says, gaps: c.read?.gaps })),
      tz: await getTimeZone(),
    });
    const target = report.platforms.map((p) => p.handle).filter(Boolean).slice(0, 3).join(" · ") || host;
    await withDbRetry(() =>
      prisma.report.create({ data: { workspaceId, kind: "social", target, score: report.score, data: toJson(report) } }),
    );
  } catch (e) {
    console.warn("Auto social sync skipped:", e instanceof Error ? e.message : e);
  }
}

export async function generateBrandStrategy(formOrNote?: FormData | string) {
  return run(async (workspaceId) => {
    const rawNote = typeof formOrNote === "string"
      ? formOrNote
      : formOrNote instanceof FormData
        ? String(formOrNote.get("focusNote") ?? "")
        : "";
    const focusNote = rawNote.trim().slice(0, 800) || undefined;
    await ensureFreshSocialIntelligence(workspaceId);
    const brain = await buildBrandBrain(workspaceId);
    const strategy = await writeBrandStrategy(brain, focusNote);
    await withDbRetry(() =>
      prisma.workspace.update({
        where: { id: workspaceId },
        data: { brandStrategy: toJson(strategy) },
      }),
    );
    return "Brand Strategy synthesized from your site, live social channels, and audits";
  });
}

export async function saveBrandStrategy(input: BrandStrategy) {
  return run(async (workspaceId) => {
    const s = z.object({
      diagnosis: z.object({ currentReality: line(1000), coreConstraint: line(600), strategicBet: line(600) }),
      positioning: z.object({
        category: line(160),
        forWhom: line(300),
        need: line(300),
        uniqueMechanism: line(300),
        statement: line(600),
        oldWay: line(400),
        newWay: line(400),
      }),
      icps: z.array(z.object({
        name: line(120),
        roleOrProfile: line(240),
        pain: line(400),
        trigger: line(300),
        desiredOutcome: line(300),
        whereTheyHangOut: line(240),
      })).min(1).max(4),
      competitiveWedge: z.array(z.object({
        againstWhom: line(160),
        marketGap: line(400),
        ourWedge: line(400),
        proofToLeadWith: z.string().trim().max(400),
      })).min(1).max(5),
      messaging: z.object({
        tagline: line(160),
        pitch10s: line(300),
        pitch30s: line(800),
        pillars: z.array(z.object({
          name: line(120),
          narrative: line(600),
          proofQuote: z.string().trim().max(400),
          formats: z.array(z.string().trim().max(60)).max(6),
          sampleAngles: z.array(z.string().trim().max(240)).max(6),
        })).min(1).max(5),
        objections: z.array(z.object({
          objection: line(300),
          rootFear: line(300),
          counterMessage: line(500),
          proof: z.string().trim().max(300),
        })).min(1).max(6),
      }),
      voiceAndVisual: z.object({
        toneTraits: z.array(z.string().trim().max(60)).max(6),
        weSoundLike: z.array(z.string().trim().max(300)).max(5),
        neverSoundLike: z.array(z.string().trim().max(300)).max(5),
        visualDirection: line(600),
        channelVoice: z.array(z.object({ channel: line(60), shift: line(300) })).max(6),
      }),
    }).parse(input);
    await prisma.workspace.update({
      where: { id: workspaceId },
      data: { brandStrategy: toJson({ ...s, updatedAt: new Date().toISOString() }) },
    });
    return "Brand Strategy saved";
  });
}

export async function generateGtmPlan(form: FormData) {
  return run(async (workspaceId) => {
    const d = z.object({
      motion: z.enum(GTM_MOTIONS).catch("INBOUND_PIPELINE"),
      objective: line(400),
      budgetNote: optional(300),
      horizonDays: z.coerce.number().int().min(30).max(180).catch(90),
    }).parse(Object.fromEntries(form));
    await ensureFreshSocialIntelligence(workspaceId);
    const brain = await buildBrandBrain(workspaceId);
    const gtm = await writeGtmPlan(brain, {
      motion: d.motion,
      objective: d.objective,
      budgetNote: d.budgetNote ?? undefined,
      horizonDays: d.horizonDays,
    });
    await withDbRetry(() =>
      prisma.workspace.update({
        where: { id: workspaceId },
        data: { gtmPlan: toJson(gtm) },
      }),
    );
    return "Tailored GTM plan built";
  });
}

export async function deployGtmInitiative(initiativeId: string) {
  return run(async (workspaceId) => {
    const brain = await buildBrandBrain(workspaceId);
    if (!brain.gtm) throw new Error("Generate a GTM plan first.");
    const gtm: GtmPlan = structuredClone(brain.gtm);
    let target: GtmPlan["phases"][number]["initiatives"][number] | null = null;
    for (const p of gtm.phases) {
      const found = p.initiatives.find((x) => x.id === initiativeId);
      if (found) {
        target = found;
        break;
      }
    }
    if (!target) throw new Error("That initiative is no longer in your GTM plan.");
    const msg = await deployGtmInitiativeToWorkspace(brain, target, await getTimeZone());
    target.deployedAt = new Date().toISOString();
    await withDbRetry(() => prisma.workspace.update({ where: { id: workspaceId }, data: { gtmPlan: toJson(gtm) } }));
    return msg;
  });
}

export async function deployGtmPhase(phaseNumber: number) {
  return run(async (workspaceId) => {
    const brain = await buildBrandBrain(workspaceId);
    if (!brain.gtm) throw new Error("Generate a GTM plan first.");
    const gtm: GtmPlan = structuredClone(brain.gtm);
    const phase = gtm.phases.find((p) => p.phase === phaseNumber);
    if (!phase) throw new Error("Phase not found.");
    const tz = await getTimeZone();
    let deployed = 0;
    for (const init of phase.initiatives) {
      if (init.deployedAt) continue;
      await deployGtmInitiativeToWorkspace(brain, init, tz);
      init.deployedAt = new Date().toISOString();
      deployed++;
    }
    if (!deployed) return `Phase ${phaseNumber} is already deployed.`;
    await withDbRetry(() => prisma.workspace.update({ where: { id: workspaceId }, data: { gtmPlan: toJson(gtm) } }));
    return `Deployed ${deployed} initiatives from Phase ${phaseNumber} into your workspace`;
  });
}

export async function deployHeroCampaign(heroId: string) {
  return run(async (workspaceId) => {
    const brain = await buildBrandBrain(workspaceId);
    if (!brain.gtm?.heroCampaigns?.length) throw new Error("Generate a GTM plan first.");
    const gtm: GtmPlan = structuredClone(brain.gtm);
    const hero = gtm.heroCampaigns?.find((h) => h.id === heroId);
    if (!hero) throw new Error("That hero campaign is no longer in your GTM plan.");
    const msg = await deployGtmInitiativeToWorkspace(
      brain,
      {
        id: hero.id,
        title: `${hero.name} — ${hero.hookLine}`.slice(0, 120),
        area: "content",
        why: `${hero.concept} (${hero.timing})`,
        deliverableType: "campaign",
        minutes: 90,
      },
      await getTimeZone(),
    );
    hero.deployedAt = new Date().toISOString();
    await withDbRetry(() => prisma.workspace.update({ where: { id: workspaceId }, data: { gtmPlan: toJson(gtm) } }));
    return msg;
  });
}

export async function createCounterCampaign(competitorId: string) {
  return run(async (workspaceId) => {
    const comp = await prisma.competitor.findFirst({ where: { id: id.parse(competitorId), workspaceId } });
    if (!comp) throw new Error("Competitor not found.");
    const brain = await buildBrandBrain(workspaceId);
    const read = comp.read as { says?: string; gaps?: string[]; answer?: string } | null;
    const msg = await deployGtmInitiativeToWorkspace(
      brain,
      {
        id: `comp-${comp.id}`,
        title: `Counter ${comp.name}: ${read?.gaps?.[0] || "Differentiation Sprint"}`.slice(0, 120),
        area: "ads",
        why: read?.answer || `Highlight our advantage where ${comp.name} stays silent.`,
        deliverableType: "campaign",
        minutes: 60,
      },
      await getTimeZone(),
    );
    return msg;
  });
}

export async function refreshVcmoBrief() {
  return run(async (workspaceId) => {
    const brain = await buildBrandBrain(workspaceId);
    const brief = await writeVcmoBrief(brain);
    await withDbRetry(() => prisma.workspace.update({ where: { id: workspaceId }, data: { vcmoBrief: toJson(brief) } }));
    return "Weekly vCMO review updated";
  });
}

export async function applyVcmoAdjustment(adjustmentId: string) {
  return run(async (workspaceId) => {
    const w = await prisma.workspace.findUniqueOrThrow({ where: { id: workspaceId }, select: { vcmoBrief: true } });
    const current = w.vcmoBrief as unknown as VcmoBrief | null;
    if (!current) throw new Error("Run a vCMO review first.");
    const adj = current.adjustments.find((a) => a.id === adjustmentId);
    if (!adj) throw new Error("Adjustment not found.");
    const brain = await buildBrandBrain(workspaceId);
    const msg = await deployGtmInitiativeToWorkspace(
      brain,
      {
        id: adj.id,
        title: adj.title,
        area: adj.area,
        why: adj.rationale,
        deliverableType: adj.actionKind === "campaign" ? "campaign" : adj.actionKind === "post" ? "content_sprint" : "task",
      },
      await getTimeZone(),
    );
    adj.appliedAt = new Date().toISOString();
    await withDbRetry(() => prisma.workspace.update({ where: { id: workspaceId }, data: { vcmoBrief: toJson(current) } }));
    return msg;
  });
}
