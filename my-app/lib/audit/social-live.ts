import "server-only";
import Papa from "papaparse";
import { readSheet } from "read-excel-file/node";
import { z } from "zod";
import { askJson } from "@/lib/ai";
import { prisma } from "@/lib/prisma";
import { open as unseal } from "@/lib/mail/vault";
import { contactSheet, readPage } from "@/lib/site";
import type { FacebookDetails } from "@/lib/social";
import { graph } from "@/lib/social/facebook";
import { instagramUnified } from "@/lib/social/instagram";
import { discoverInstagram, instagramHandle, type DiscoveredAccount, type DiscoveredMedia } from "@/lib/social/instagram-discovery";
import { igBase, instagramPostStats } from "@/lib/social/meta-publish";
import type { PostStats } from "@/lib/types";
import type { SocialPlatformSnapshot, SocialPostSample, SocialReport } from "./types";

interface IgAuth {
  base: string;
  ownId: string;
  token: string;
}

interface FbAuth {
  pageId: string;
  pageName: string;
  pageToken: string;
  userToken?: string | null;
  adAccountId?: string | null;
}

export interface CompetitorIgSnapshot {
  competitor: string;
  handle: string;
  followers: number;
  postsPerWeek: number;
  engagementRate: number;
  formatMix: { format: string; share: number }[];
  topHooks: string[];
}

export interface LiveSocialBundle {
  platforms: SocialPlatformSnapshot[];
  visualGridRead?: string;
  paidAds?: SocialReport["paidAdsSummary"];
  competitorIg: CompetitorIgSnapshot[];
  linkedinClicks30d: number;
  notes: string[];
}

const igMediaKind = (m: DiscoveredMedia) =>
  m.media_product_type === "REELS" ? "Reels" : m.media_type === "CAROUSEL_ALBUM" ? "Carousels" : m.media_type === "VIDEO" ? "Videos" : "Photos";

function calcCadence(datesMs: number[]) {
  const sorted = datesMs.filter((n) => !Number.isNaN(n)).sort((a, b) => b - a);
  if (sorted.length <= 1) return sorted.length ? 0.2 : 0;
  const spanDays = Math.max(7, (sorted[0] - sorted[sorted.length - 1]) / 86_400_000);
  return Math.round(((sorted.length - 1) / spanDays) * 7 * 10) / 10;
}

function summarizePosts(items: SocialPostSample[]): { topPosts: SocialPostSample[]; worstPosts: SocialPostSample[] } {
  const score = (p: SocialPostSample) => (p.views ?? 0) * 0.05 + p.likes + p.comments * 3 + (p.shares ?? 0) * 4;
  const sorted = [...items].sort((a, b) => score(b) - score(a));
  return {
    topPosts: sorted.slice(0, 3),
    worstPosts: sorted.length > 3 ? sorted.slice(-3).reverse() : [],
  };
}

async function analyzeGridVisuals(brandName: string, buffers: Buffer[]) {
  if (buffers.length < 2) return undefined;
  try {
    const sheet = buffers.length === 1 ? buffers[0] : await contactSheet(buffers.slice(0, 12).map((data) => ({ data })));
    const seen = await askJson(
      z.object({
        visualStyle: z.string().catch(""),
        consistency: z.string().catch(""),
        textVsHuman: z.string().catch(""),
      }),
      `Inspect these ${buffers.length} social feed posts/screenshots for ${brandName}.
Return JSON:
{
  "visualStyle": "1-2 sentences describing the actual visual styles/colors/layouts visible (note if multiple clashing styles exist)",
  "consistency": "1 sentence on whether the grid looks cohesive or improvised",
  "textVsHuman": "what share looks like company/event flyers or text cards vs real people, product, or stories"
}`,
      { job: "see", image: sheet, maxTokens: 500, temperature: 0.2 },
    );
    return [seen.visualStyle, seen.consistency, seen.textVsHuman].filter(Boolean).join(" ");
  } catch {
    return undefined;
  }
}

export async function loadMetaTokens(workspaceId: string) {
  const [igRow, fbRow, ytRow, liRow] = await Promise.all([
    prisma.integration.findFirst({ where: { workspaceId, platform: "INSTAGRAM", isConnected: true } }),
    prisma.integration.findFirst({ where: { workspaceId, platform: "FACEBOOK", isConnected: true } }),
    prisma.integration.findFirst({ where: { workspaceId, platform: "YOUTUBE", isConnected: true } }),
    prisma.integration.findFirst({ where: { workspaceId, platform: "LINKEDIN", isConnected: true } }),
  ]);

  let fbAuth: FbAuth | null = null;
  if (fbRow?.accountId) {
    try {
      const pageToken = unseal(fbRow.accessToken, workspaceId);
      const userToken = fbRow.refreshToken ? unseal(fbRow.refreshToken, workspaceId) : null;
      const details = (fbRow.details as FacebookDetails | null) ?? null;
      fbAuth = {
        pageId: fbRow.accountId,
        pageName: fbRow.accountName ?? "Facebook Page",
        pageToken,
        userToken,
        adAccountId: details?.adAccountId ?? details?.adAccounts?.[0]?.id ?? null,
      };
    } catch {
      fbAuth = null;
    }
  }

  let igAuth: IgAuth | null = null;
  if (igRow?.accountId) {
    try {
      const token = unseal(igRow.accessToken, workspaceId);
      igAuth = { base: igBase(instagramUnified()), ownId: igRow.accountId, token };
    } catch {
      igAuth = null;
    }
  }
  // If Instagram isn't connected directly, check if the connected Facebook Page exposes its linked IG Business Account.
  if (!igAuth && fbAuth) {
    const linked = await graph<{ instagram_business_account?: { id: string; username?: string } }>(fbAuth.pageId, fbAuth.pageToken, {
      query: { fields: "instagram_business_account{id,username}" },
    }).catch(() => null);
    if (linked?.instagram_business_account?.id) {
      igAuth = {
        base: igBase(true),
        ownId: linked.instagram_business_account.id,
        token: fbAuth.pageToken,
      };
    }
  }

  let youtubeAuth: { accessToken: string; refreshToken?: string | null } | null = null;
  if (ytRow) {
    try {
      youtubeAuth = {
        accessToken: unseal(ytRow.accessToken, workspaceId),
        refreshToken: ytRow.refreshToken ? unseal(ytRow.refreshToken, workspaceId) : null,
      };
    } catch {
      youtubeAuth = null;
    }
  }

  return {
    igAuth,
    igConnectedName: igRow?.accountName ?? null,
    fbAuth,
    youtubeAuth,
    linkedinAccountName: liRow?.accountName ?? null,
  };
}

export async function pullInstagramLive(
  brandName: string,
  igAuth: IgAuth,
  handleInput?: string,
): Promise<{ snapshot: SocialPlatformSnapshot; visualGridRead?: string }> {
  const ownProfile = await graph<DiscoveredAccount>(`${igAuth.base}/${igAuth.ownId}`, igAuth.token, {
    query: { fields: "id,username,name,biography,website,followers_count,follows_count,media_count" },
  }).catch(() => null);

  let targetHandle = ownProfile?.username ?? "";
  if (handleInput) {
    try {
      targetHandle = instagramHandle(handleInput);
    } catch {
      targetHandle = handleInput.replace(/^@/, "").trim();
    }
  }
  if (!targetHandle) throw new Error("No Instagram handle found.");

  const acc = await discoverInstagram(igAuth.base, igAuth.ownId, igAuth.token, targetHandle, 25);
  const media = acc.media?.data ?? [];
  const followers = acc.followers_count ?? 0;
  const isOwn = ownProfile && ownProfile.username.toLowerCase() === acc.username.toLowerCase();

  // Pull views, reach, and shares on the 6 most recent posts when inspecting the workspace's own account.
  const insightsById = new Map<string, { views?: number; reach?: number; shares?: number }>();
  if (isOwn) {
    await Promise.all(
      media.slice(0, 6).map(async (m) => {
        const st = await instagramPostStats(igAuth.base, m.id, igAuth.token).catch(() => null);
        if (st) insightsById.set(m.id, { views: st.views, reach: st.reach, shares: st.reposts });
      }),
    );
  }

  const samples: SocialPostSample[] = media.map((m) => {
    const ins = insightsById.get(m.id);
    return {
      caption: (m.caption ?? "").replace(/\s+/g, " ").trim().slice(0, 260),
      format: igMediaKind(m),
      likes: m.like_count ?? 0,
      comments: m.comments_count ?? 0,
      shares: ins?.shares,
      reach: ins?.reach,
      views: ins?.views,
      when: m.timestamp.slice(0, 10),
      link: m.permalink,
    };
  });

  const avgEng = media.length
    ? media.reduce((s, m) => s + (m.like_count ?? 0) + (m.comments_count ?? 0), 0) / media.length
    : 0;
  const engagementRate = followers && media.length ? Math.round((avgEng / followers) * 1000) / 10 : 0;

  const mixMap = new Map<string, number>();
  for (const m of media) {
    const k = igMediaKind(m);
    mixMap.set(k, (mixMap.get(k) ?? 0) + 1);
  }
  const formatMix = [...mixMap].map(([format, c]) => ({
    format,
    share: Math.round((c / Math.max(1, media.length)) * 100),
  }));

  const picBuffers = (
    await Promise.all(
      media.slice(0, 12).map(async (m): Promise<Buffer | null> => {
        const src = m.media_type === "VIDEO" ? m.thumbnail_url : m.media_url ?? m.thumbnail_url;
        if (!src) return null;
        try {
          const r = await fetch(src, { signal: AbortSignal.timeout(7000) });
          return r.ok ? Buffer.from(await r.arrayBuffer()) : null;
        } catch {
          return null;
        }
      }),
    )
  ).filter((b): b is Buffer => b !== null);

  const visualGridRead = await analyzeGridVisuals(brandName, picBuffers);
  const { topPosts, worstPosts } = summarizePosts(samples);

  return {
    snapshot: {
      platform: "INSTAGRAM",
      handle: `@${acc.username}`,
      url: `https://www.instagram.com/${acc.username}/`,
      source: "oauth_api",
      followers,
      postsPerWeek: calcCadence(media.map((m) => new Date(m.timestamp).getTime())),
      engagementRate,
      bio: acc.biography,
      linkInBio: acc.website,
      recentHooks: samples.slice(0, 12).map((s) => s.caption.slice(0, 130)).filter(Boolean),
      formatMix,
      topPosts,
      worstPosts,
      visualGridRead,
    },
    visualGridRead,
  };
}

export async function pullFacebookLive(fbAuth: FbAuth): Promise<{
  snapshot: SocialPlatformSnapshot;
  paidAds?: SocialReport["paidAdsSummary"];
}> {
  const [pageInfo, postsRes] = await Promise.all([
    graph<{ id: string; name?: string; about?: string; category?: string; fan_count?: number; followers_count?: number; website?: string; link?: string }>(
      fbAuth.pageId,
      fbAuth.pageToken,
      { query: { fields: "id,name,about,category,fan_count,followers_count,website,link" } },
    ),
    graph<{
      data?: {
        id: string;
        message?: string;
        created_time: string;
        permalink_url?: string;
        shares?: { count?: number };
        reactions?: { summary?: { total_count?: number } };
        comments?: { summary?: { total_count?: number } };
        attachments?: { data?: { type?: string; media_type?: string }[] };
      }[];
    }>(`${fbAuth.pageId}/posts`, fbAuth.pageToken, {
      query: {
        fields: "id,message,created_time,permalink_url,shares,reactions.summary(total_count).limit(0),comments.summary(total_count).limit(0),attachments{type,media_type}",
        limit: "25",
      },
    }).catch(() => ({ data: [] })),
  ]);

  const rawPosts = postsRes.data ?? [];
  const followers = pageInfo.followers_count ?? pageInfo.fan_count ?? 0;
  const samples: SocialPostSample[] = rawPosts.map((p) => {
    const att = p.attachments?.data?.[0]?.media_type || p.attachments?.data?.[0]?.type || "Text";
    return {
      caption: (p.message ?? "").replace(/\s+/g, " ").trim().slice(0, 240) || `[${att} post]`,
      format: att,
      likes: p.reactions?.summary?.total_count ?? 0,
      comments: p.comments?.summary?.total_count ?? 0,
      shares: p.shares?.count ?? 0,
      when: p.created_time.slice(0, 10),
      link: p.permalink_url,
    };
  });

  const avgEng = rawPosts.length
    ? rawPosts.reduce((s, p) => s + (p.reactions?.summary?.total_count ?? 0) + (p.comments?.summary?.total_count ?? 0) + (p.shares?.count ?? 0), 0) / rawPosts.length
    : 0;
  const engagementRate = followers && rawPosts.length ? Math.round((avgEng / followers) * 1000) / 10 : 0;

  const mixMap = new Map<string, number>();
  for (const s of samples) mixMap.set(s.format, (mixMap.get(s.format) ?? 0) + 1);
  const formatMix = [...mixMap].map(([format, c]) => ({ format, share: Math.round((c / Math.max(1, samples.length)) * 100) }));
  const { topPosts, worstPosts } = summarizePosts(samples);

  let paidAds: SocialReport["paidAdsSummary"];
  if (fbAuth.adAccountId && fbAuth.userToken) {
    const [insRes, campRes] = await Promise.all([
      graph<{ data?: { spend?: string; impressions?: string; clicks?: string; ctr?: string; cpc?: string; account_currency?: string }[] }>(
        `${fbAuth.adAccountId}/insights`,
        fbAuth.userToken,
        { query: { date_preset: "last_30d", fields: "spend,impressions,clicks,ctr,cpc,account_currency" } },
      ).catch(() => null),
      graph<{ data?: { id: string; name: string; status: string; objective?: string }[] }>(
        `${fbAuth.adAccountId}/campaigns`,
        fbAuth.userToken,
        { query: { fields: "name,status,objective", limit: "15" } },
      ).catch(() => null),
    ]);
    const row = insRes?.data?.[0];
    if (row) {
      const spend = Number(row.spend ?? 0) || 0;
      const impressions = Number(row.impressions ?? 0) || 0;
      const clicks = Number(row.clicks ?? 0) || 0;
      const ctr = Math.round((Number(row.ctr ?? 0) || 0) * 100) / 100;
      const cpc = Math.round((Number(row.cpc ?? 0) || 0) * 100) / 100;
      const activeCampaigns = (campRes?.data ?? []).filter((c) => c.status === "ACTIVE").length;
      const currency = row.account_currency || "INR";
      paidAds = {
        spend,
        currency,
        impressions,
        clicks,
        ctr,
        cpc,
        activeCampaigns,
        verdict:
          spend === 0
            ? "Ad account connected with 0 spend in the last 30 days."
            : ctr < 0.8
              ? `${currency} ${spend.toLocaleString("en-IN")} spent in 30d with low ${ctr}% CTR (${clicks} clicks) — hooks and landing match need rework before scaling.`
              : `${currency} ${spend.toLocaleString("en-IN")} spent in 30d driving ${clicks} clicks at ${ctr}% CTR (${currency} ${cpc} CPC).`,
      };
    }
  }

  return {
    snapshot: {
      platform: "FACEBOOK",
      handle: pageInfo.name || fbAuth.pageName,
      url: pageInfo.link || `https://www.facebook.com/${fbAuth.pageId}`,
      source: "oauth_api",
      followers,
      postsPerWeek: calcCadence(rawPosts.map((p) => new Date(p.created_time).getTime())),
      engagementRate,
      bio: pageInfo.about || pageInfo.category,
      linkInBio: pageInfo.website,
      recentHooks: samples.slice(0, 12).map((s) => s.caption.slice(0, 130)).filter(Boolean),
      formatMix,
      topPosts,
      worstPosts,
    },
    paidAds,
  };
}

export async function pullLinkedInWorkspaceSignals(workspaceId: string, accountName: string | null, handleOrUrl?: string) {
  const since = new Date(Date.now() - 30 * 86_400_000);
  const [publishedPosts, liClicks] = await Promise.all([
    prisma.post.findMany({
      where: { workspaceId, platform: "LINKEDIN", status: "PUBLISHED" },
      orderBy: { publishedAt: "desc" },
      take: 20,
      select: { headline: true, bodyText: true, format: true, publishedAt: true, publishedPostUrl: true, analytics: true },
    }),
    prisma.linkClick.count({
      where: {
        link: { workspaceId, source: { contains: "linkedin", mode: "insensitive" } },
        createdAt: { gte: since },
      },
    }),
  ]);

  const samples: SocialPostSample[] = publishedPosts.map((p) => {
    const st = (p.analytics as unknown as PostStats | null) ?? null;
    return {
      caption: `${p.headline}: ${p.bodyText.slice(0, 180)}`,
      format: p.format,
      likes: st?.likes ?? 0,
      comments: st?.comments ?? 0,
      shares: st?.reposts,
      views: st?.views,
      reach: st?.reach,
      when: (p.publishedAt ?? new Date()).toISOString().slice(0, 10),
      link: p.publishedPostUrl ?? undefined,
    };
  });

  const { topPosts, worstPosts } = summarizePosts(samples);
  return {
    linkedinClicks30d: liClicks,
    samples,
    topPosts,
    worstPosts,
    handle: handleOrUrl || accountName || "LinkedIn",
    connected: !!accountName,
  };
}

export async function pullCompetitorInstagrams(
  igAuth: IgAuth,
  competitors: { name: string; url: string }[],
): Promise<CompetitorIgSnapshot[]> {
  const out: CompetitorIgSnapshot[] = [];
  for (const comp of competitors.slice(0, 3)) {
    try {
      const parsed = await readPage(comp.url).catch(() => null);
      const igLink = parsed?.socials.find((s) => /instagram\.com\//i.test(s));
      if (!igLink) continue;
      const handle = instagramHandle(igLink);
      const acc = await discoverInstagram(igAuth.base, igAuth.ownId, igAuth.token, handle, 15).catch(() => null);
      if (!acc) continue;
      const media = acc.media?.data ?? [];
      const followers = acc.followers_count ?? 0;
      const avgEng = media.length
        ? media.reduce((s, m) => s + (m.like_count ?? 0) + (m.comments_count ?? 0), 0) / media.length
        : 0;
      const mixMap = new Map<string, number>();
      for (const m of media) mixMap.set(igMediaKind(m), (mixMap.get(igMediaKind(m)) ?? 0) + 1);
      out.push({
        competitor: comp.name,
        handle: `@${acc.username}`,
        followers,
        postsPerWeek: calcCadence(media.map((m) => new Date(m.timestamp).getTime())),
        engagementRate: followers && media.length ? Math.round((avgEng / followers) * 1000) / 10 : 0,
        formatMix: [...mixMap].map(([format, c]) => ({ format, share: Math.round((c / Math.max(1, media.length)) * 100) })),
        topHooks: [...media]
          .sort((a, b) => (b.like_count ?? 0) + (b.comments_count ?? 0) - ((a.like_count ?? 0) + (a.comments_count ?? 0)))
          .slice(0, 4)
          .map((m) => (m.caption ?? "").replace(/\s+/g, " ").trim().slice(0, 140))
          .filter(Boolean),
      });
    } catch {
      // Skip competitors without discoverable Business/Creator Instagram accounts
    }
  }
  return out;
}

/** Parses LinkedIn / Meta Business Suite CSV or XLSX analytics exports into a crisp text & post summary. */
export async function parseAnalyticsExport(file: File): Promise<{
  platformHint?: "LINKEDIN" | "INSTAGRAM" | "FACEBOOK";
  posts: SocialPostSample[];
  summaryText: string;
} | null> {
  const buf = Buffer.from(await file.arrayBuffer());
  const lower = file.name.toLowerCase();
  let rows: string[][] = [];
  try {
    if (lower.endsWith(".xlsx") || lower.endsWith(".xls")) {
      const sheet = await readSheet(buf);
      rows = sheet.map((r) => r.map((c) => String(c ?? "").trim()));
    } else {
      const text = buf.toString("utf8").replace(/^\uFEFF/, "");
      rows = Papa.parse<string[]>(text, { skipEmptyLines: true }).data;
    }
  } catch {
    return null;
  }

  // LinkedIn Page exports often have a title row before the real column header row.
  const headerIdx = rows.findIndex((r) => r.some((c) => /post title|caption|impressions|engagement|reach|likes|reactions|clicks/i.test(c)));
  if (headerIdx < 0) {
    const flat = rows.slice(0, 40).map((r) => r.filter(Boolean).join(" | ")).filter(Boolean).join("\n");
    return flat ? { posts: [], summaryText: flat.slice(0, 3500) } : null;
  }

  const headers = rows[headerIdx].map((h) => h.toLowerCase());
  const col = (...re: RegExp[]) => headers.findIndex((h) => re.some((r) => r.test(h)));
  const titleIdx = col(/post title|caption|description|message|post/i);
  const dateIdx = col(/created|date|publish|time/i);
  const impIdx = col(/impressions|views|reach/i);
  const likesIdx = col(/likes|reactions/i);
  const commIdx = col(/comments/i);
  const shareIdx = col(/shares|reposts/i);
  const typeIdx = col(/post type|media|format|type/i);

  const joinedHeaders = headers.join(" ");
  const platformHint = /impressions|reposts|update/i.test(joinedHeaders) && /linkedin|click/i.test(joinedHeaders)
    ? "LINKEDIN"
    : /reels|reach|saves/i.test(joinedHeaders)
      ? "INSTAGRAM"
      : undefined;

  const num = (v?: string) => Number((v ?? "").replace(/[^\d.]/g, "")) || 0;
  const posts: SocialPostSample[] = [];
  for (const r of rows.slice(headerIdx + 1, headerIdx + 60)) {
    const caption = (titleIdx >= 0 ? r[titleIdx] : r.find((c) => c.length > 20)) ?? "";
    if (!caption) continue;
    posts.push({
      caption: caption.slice(0, 240),
      format: (typeIdx >= 0 ? r[typeIdx] : "") || "Post",
      likes: likesIdx >= 0 ? num(r[likesIdx]) : 0,
      comments: commIdx >= 0 ? num(r[commIdx]) : 0,
      shares: shareIdx >= 0 ? num(r[shareIdx]) : undefined,
      views: impIdx >= 0 ? num(r[impIdx]) : undefined,
      when: (dateIdx >= 0 ? r[dateIdx] : "").slice(0, 12) || "Recent",
    });
  }
  const summaryText = rows.slice(headerIdx, headerIdx + 30).map((r) => r.filter(Boolean).join(" | ")).join("\n").slice(0, 3500);
  return { platformHint, posts, summaryText };
}

/** Reads up to 6 uploaded screenshots (IG profile/grid, FB page, LinkedIn feed/analytics) using Qwen Vision. */
export async function extractFromScreenshots(brandName: string, buffers: Buffer[]): Promise<{
  summary: string;
  extractedMetrics: { platform: string; bio: string; followers?: string; hooks: string[]; visualNotes: string }[];
} | null> {
  if (!buffers.length) return null;
  const image = buffers.length === 1 ? buffers[0] : await contactSheet(buffers.slice(0, 6).map((data) => ({ data })));
  try {
    return await askJson(
      z.object({
        summary: z.string().catch(""),
        extractedMetrics: z.array(z.object({
          platform: z.string(),
          bio: z.string().catch(""),
          followers: z.string().optional(),
          hooks: z.array(z.string()).catch([]),
          visualNotes: z.string().catch(""),
        })).catch([]),
      }),
      `Read these social media screenshots for ${brandName} carefully (Instagram, Facebook, LinkedIn, or Ads Manager).
Extract EVERY visible real detail: follower count, bio text, visible post headlines/hooks, engagement numbers (likes/views/impressions), and visual style consistency. Do not invent anything not visible.
Return JSON:
{
  "summary": "2-3 sentence factual readout of what is visibly shown across the screenshots",
  "extractedMetrics": [{"platform": "Instagram|Facebook|LinkedIn|Meta Ads", "bio": "exact visible bio/headline", "followers": "visible count", "hooks": ["visible post captions/titles"], "visualNotes": "template, colors, and content types visible"}]
}`,
      { job: "see", image, maxTokens: 1200, temperature: 0.1 },
    );
  } catch {
    return null;
  }
}
