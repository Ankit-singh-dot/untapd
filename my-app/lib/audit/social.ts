import "server-only";
import * as cheerio from "cheerio";
import { z } from "zod";
import { askJson, HOUSE_RULES, tidy } from "@/lib/ai";
import { safeFetch } from "@/lib/safe-fetch";
import { getYouTubeClient } from "@/lib/social/youtube";
import {
  extractFromScreenshots,
  loadMetaTokens,
  pullCompetitorInstagrams,
  pullFacebookLive,
  pullInstagramLive,
  pullLinkedInWorkspaceSignals,
  type CompetitorIgSnapshot,
} from "@/lib/audit/social-live";
import { summarise } from "@/lib/audit/summary";
import {
  scoreChecks,
  type Check,
  type Section,
  type SocialPlatformSnapshot,
  type SocialPostSample,
  type SocialReport,
} from "@/lib/audit/types";

export interface SocialAuditInput {
  workspaceId: string;
  brandName: string;
  host: string;
  websiteUrl?: string | null;
  websiteOneLine?: string;
  websiteSocialLinks: string[];
  profile: {
    archetype: string;
    ticketSize: string;
    salesMotion: string;
    geography: string;
    differentiator: string;
    elevatorPitch?: string;
    audience?: string;
  };
  handles: {
    instagram?: string;
    linkedin?: string;
    youtube?: string;
    twitter?: string;
    facebook?: string;
  };
  snapshotNotes?: string;
  screenshots?: Buffer[];
  analyticsExport?: {
    platformHint?: "LINKEDIN" | "INSTAGRAM" | "FACEBOOK";
    posts: SocialPostSample[];
    summaryText: string;
  } | null;
  competitors?: { name: string; url: string; says?: string; gaps?: string[] }[];
  tz: string;
}

const ARCHETYPE_EXPECTED_CHANNELS: Record<string, SocialPlatformSnapshot["platform"][]> = {
  B2B_SERVICE: ["LINKEDIN", "YOUTUBE"],
  SAAS_TECH: ["LINKEDIN", "TWITTER", "YOUTUBE"],
  D2C_BRAND: ["INSTAGRAM", "FACEBOOK", "YOUTUBE"],
  LOCAL_MULTI_BRANCH: ["INSTAGRAM", "FACEBOOK"],
  MARKETPLACE_COMMUNITY: ["INSTAGRAM", "LINKEDIN", "FACEBOOK"],
};

async function fetchPublicYouTube(urlOrHandle: string): Promise<Partial<SocialPlatformSnapshot> | null> {
  const raw = urlOrHandle.trim();
  const target = /^https?:\/\//i.test(raw) ? raw : `https://www.youtube.com/${raw.startsWith("@") ? raw : `@${raw.replace(/^@/, "")}`}`;
  try {
    const res = await safeFetch(target, { timeout: 9000 });
    const html = res.body.toString("utf8");
    const $ = cheerio.load(html);
    const title = $('meta[property="og:title"]').attr("content") || $("title").text();
    const bio = $('meta[property="og:description"]').attr("content") || $('meta[name="description"]').attr("content") || "";
    const channelId =
      /"channelId":"(UC[a-zA-Z0-9_-]{20,})"/.exec(html)?.[1] ||
      /youtube\.com\/channel\/(UC[a-zA-Z0-9_-]{20,})/.exec(res.url)?.[1];

    const recentHooks: string[] = [];
    let postsPerWeek: number | undefined;
    if (channelId) {
      const rss = await safeFetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`, { timeout: 8000 }).catch(() => null);
      if (rss && rss.status < 400) {
        const xml = rss.body.toString("utf8");
        const titles = [...xml.matchAll(/<entry>[\s\S]*?<title>([^<]+)<\/title>/g)].map((m) => m[1].trim()).slice(0, 10);
        recentHooks.push(...titles);
        const dates = [...xml.matchAll(/<published>([^<]+)<\/published>/g)].slice(1, 11).map((m) => new Date(m[1]).getTime()).filter((n) => !Number.isNaN(n));
        if (dates.length >= 2) {
          const spanDays = Math.max(7, (Math.max(...dates) - Math.min(...dates)) / 86_400_000);
          postsPerWeek = Math.round(((dates.length - 1) / spanDays) * 7 * 10) / 10;
        }
      }
    }
    return {
      platform: "YOUTUBE",
      handle: title ? title.replace(/ - YouTube$/i, "").trim() : raw,
      url: res.url,
      source: "public_feed",
      bio: bio.slice(0, 260),
      postsPerWeek,
      recentHooks,
      formatMix: recentHooks.length ? [{ format: "Video / Shorts", share: 100 }] : [],
    };
  } catch {
    return null;
  }
}

async function fetchConnectedYouTube(auth: { accessToken: string; refreshToken?: string | null }): Promise<Partial<SocialPlatformSnapshot> | null> {
  try {
    const yt = getYouTubeClient(auth.accessToken, auth.refreshToken);
    const ch = await yt.channels.list({ part: ["snippet", "statistics", "contentDetails"], mine: true });
    const item = ch.data.items?.[0];
    if (!item) return null;
    const uploads = item.contentDetails?.relatedPlaylists?.uploads;
    const recentHooks: string[] = [];
    let postsPerWeek: number | undefined;
    if (uploads) {
      const pl = await yt.playlistItems.list({ part: ["snippet"], playlistId: uploads, maxResults: 12 });
      const vids = pl.data.items ?? [];
      for (const v of vids) if (v.snippet?.title) recentHooks.push(v.snippet.title);
      const dates = vids.map((v) => new Date(v.snippet?.publishedAt ?? "").getTime()).filter((n) => !Number.isNaN(n));
      if (dates.length >= 2) {
        const spanDays = Math.max(7, (Math.max(...dates) - Math.min(...dates)) / 86_400_000);
        postsPerWeek = Math.round(((dates.length - 1) / spanDays) * 7 * 10) / 10;
      }
    }
    return {
      platform: "YOUTUBE",
      handle: item.snippet?.customUrl || item.snippet?.title || "YouTube Channel",
      url: item.id ? `https://www.youtube.com/channel/${item.id}` : undefined,
      source: "oauth_api",
      followers: Number(item.statistics?.subscriberCount ?? 0) || undefined,
      postsPerWeek,
      bio: (item.snippet?.description ?? "").slice(0, 260),
      recentHooks,
      formatMix: recentHooks.length ? [{ format: "Video / Shorts", share: 100 }] : [],
    };
  } catch {
    return null;
  }
}

async function fetchPublicMetaSnippet(urlOrHandle: string, platform: "LINKEDIN" | "TWITTER" | "FACEBOOK"): Promise<Partial<SocialPlatformSnapshot> | null> {
  const raw = urlOrHandle.trim();
  const url = /^https?:\/\//i.test(raw)
    ? raw
    : platform === "TWITTER"
      ? `https://x.com/${raw.replace(/^@/, "")}`
      : platform === "LINKEDIN"
        ? `https://www.linkedin.com/company/${raw.replace(/^@/, "")}`
        : `https://www.facebook.com/${raw.replace(/^@/, "")}`;
  try {
    const res = await safeFetch(url, { timeout: 6000 });
    if (res.status >= 400) return { platform, handle: raw, url, source: "site_link" };
    const $ = cheerio.load(res.body.toString("utf8"));
    const desc = $('meta[property="og:description"]').attr("content") || $('meta[name="description"]').attr("content") || "";
    const title = $('meta[property="og:title"]').attr("content") || "";
    return {
      platform,
      handle: title ? title.replace(/\s*\|\s*LinkedIn$/i, "").slice(0, 80) : raw,
      url: res.url,
      source: desc ? "public_feed" : "site_link",
      bio: desc.slice(0, 280) || undefined,
      recentHooks: [],
      formatMix: [],
    };
  } catch {
    return { platform, handle: raw, url, source: "site_link", recentHooks: [], formatMix: [] };
  }
}

const socialAiSchema = z.object({
  profileFunnelScore: z.coerce.number().min(1).max(10).catch(5),
  profileFunnelDetail: z.string().catch(""),
  hookScore: z.coerce.number().min(1).max(10).catch(5),
  hookVerdict: z.string().catch(""),
  formatVerdict: z.string().catch(""),
  funnelVerdict: z.string().catch(""),
  pillarBalanceNote: z.string().catch(""),
  channelScorecard: z.array(z.object({
    channel: z.string(),
    scoreOutOf10: z.coerce.number().min(1).max(10).catch(5),
    whatWorks: z.string(),
    biggestLeak: z.string(),
  })).catch([]),
  postAutopsy: z.object({
    totalAnalyzed: z.coerce.number().catch(0),
    mixSummary: z.string().catch(""),
    bestPostLesson: z.string().catch(""),
    worstPostLesson: z.string().catch(""),
    visualGridVerdict: z.string().catch(""),
  }).optional(),
  consistencyGaps: z.array(z.object({
    claimOrFact: z.string(),
    discrepancy: z.string(),
    fix: z.string(),
  })).catch([]),
  dominantThemes: z.array(z.string()).catch([]),
  missingPillars: z.array(z.string()).catch([]),
  recommendedCadence: z.array(z.object({
    platform: z.string(),
    role: z.string(),
    frequency: z.string(),
    bestFormats: z.array(z.string()).catch([]),
  })).catch([]),
  competitorBenchmark: z.array(z.object({
    competitor: z.string(),
    whatTheyDoBetter: z.string(),
    gapYouCanOwn: z.string(),
  })).catch([]),
  bioRewrites: z.array(z.object({
    platform: z.string(),
    current: z.string().catch(""),
    rewritten: z.string(),
  })).catch([]),
  sprint14Days: z.array(z.object({
    day: z.string(),
    platform: z.string(),
    format: z.string(),
    hook: z.string(),
    pillar: z.string(),
  })).catch([]),
});

export async function runSocialAudit(input: SocialAuditInput): Promise<SocialReport> {
  const tokens = await loadMetaTokens(input.workspaceId);
  const platforms: SocialPlatformSnapshot[] = [];
  const runtimeNotes: string[] = [];
  let visualGridRead: string | undefined;
  let paidAds: SocialReport["paidAdsSummary"];
  let competitorIg: CompetitorIgSnapshot[] = [];

  // 1. Live Instagram (Connected IG OR linked via Facebook Page)
  const igTarget = input.handles.instagram || tokens.igConnectedName || undefined;
  if (tokens.igAuth) {
    try {
      const igLive = await pullInstagramLive(input.brandName, tokens.igAuth, igTarget);
      platforms.push(igLive.snapshot);
      visualGridRead = igLive.visualGridRead;
      if (input.competitors?.length) {
        competitorIg = await pullCompetitorInstagrams(tokens.igAuth, input.competitors);
      }
    } catch (e) {
      runtimeNotes.push(e instanceof Error ? e.message : "Could not read Instagram API");
      if (igTarget) {
        platforms.push({
          platform: "INSTAGRAM",
          handle: igTarget.startsWith("@") ? igTarget : `@${igTarget}`,
          url: `https://www.instagram.com/${igTarget.replace(/^@/, "")}/`,
          source: input.snapshotNotes || input.screenshots?.length ? "snapshot_input" : "site_link",
          recentHooks: [],
          formatMix: [],
          notes: runtimeNotes[runtimeNotes.length - 1],
        });
      }
    }
  } else if (igTarget) {
    platforms.push({
      platform: "INSTAGRAM",
      handle: igTarget.startsWith("@") ? igTarget : `@${igTarget}`,
      url: `https://www.instagram.com/${igTarget.replace(/^@/, "")}/`,
      source: input.analyticsExport?.platformHint === "INSTAGRAM"
        ? "csv_export"
        : input.snapshotNotes || input.screenshots?.length
          ? "snapshot_input"
          : "site_link",
      recentHooks: input.analyticsExport?.platformHint === "INSTAGRAM"
        ? input.analyticsExport.posts.slice(0, 10).map((p) => p.caption.slice(0, 120))
        : [],
      topPosts: input.analyticsExport?.platformHint === "INSTAGRAM" ? input.analyticsExport.posts.slice(0, 3) : undefined,
      formatMix: [],
      notes: "Connect Instagram or Facebook in Accounts for live 25-post & reach/views pull.",
    });
  }

  // 2. Live Facebook Page + Meta Ad Account
  if (tokens.fbAuth) {
    try {
      const fbLive = await pullFacebookLive(tokens.fbAuth);
      platforms.push(fbLive.snapshot);
      paidAds = fbLive.paidAds;
    } catch (e) {
      runtimeNotes.push(`Facebook Graph: ${e instanceof Error ? e.message : "unavailable"}`);
    }
  } else if (input.handles.facebook) {
    const pub = await fetchPublicMetaSnippet(input.handles.facebook, "FACEBOOK");
    if (pub) {
      platforms.push({
        platform: "FACEBOOK",
        handle: pub.handle ?? input.handles.facebook,
        url: pub.url,
        source: input.snapshotNotes || input.screenshots?.length ? "snapshot_input" : (pub.source ?? "site_link"),
        bio: pub.bio,
        recentHooks: [],
        formatMix: [],
        notes: "Connect Facebook in Accounts to pull Page posts, reactions, and Meta Ad spend/CTR.",
      });
    }
  }

  // 3. LinkedIn (Connected profile + workspace LinkedIn posts + TrackedLink clicks + CSV/Public)
  const liSignals = await pullLinkedInWorkspaceSignals(input.workspaceId, tokens.linkedinAccountName, input.handles.linkedin);
  const liExport = input.analyticsExport?.platformHint === "LINKEDIN" ? input.analyticsExport : null;
  if (tokens.linkedinAccountName || input.handles.linkedin || liSignals.samples.length > 0 || liExport) {
    const pubLi = input.handles.linkedin ? await fetchPublicMetaSnippet(input.handles.linkedin, "LINKEDIN") : null;
    const mergedPosts = liExport?.posts.length ? liExport.posts : liSignals.samples;
    const scoredPosts = [...mergedPosts].sort(
      (a, b) => (b.views ?? 0) * 0.05 + b.likes + b.comments * 3 - ((a.views ?? 0) * 0.05 + a.likes + a.comments * 3),
    );
    platforms.push({
      platform: "LINKEDIN",
      handle: pubLi?.handle || liSignals.handle,
      url: pubLi?.url || (input.handles.linkedin?.startsWith("http") ? input.handles.linkedin : undefined),
      source: liExport ? "csv_export" : tokens.linkedinAccountName ? "oauth_api" : (pubLi?.source ?? "site_link"),
      bio: pubLi?.bio,
      recentHooks: mergedPosts.slice(0, 10).map((p) => p.caption.slice(0, 130)),
      topPosts: scoredPosts.slice(0, 3),
      worstPosts: scoredPosts.length > 3 ? scoredPosts.slice(-3).reverse() : undefined,
      formatMix: [],
      notes: `${liSignals.linkedinClicks30d} tracked link clicks from LinkedIn in the last 30 days.${tokens.linkedinAccountName ? ` Connected as ${tokens.linkedinAccountName}.` : ""}`,
    });
  }

  // 4. YouTube & X
  if (input.handles.youtube) {
    const yt = (tokens.youtubeAuth ? await fetchConnectedYouTube(tokens.youtubeAuth) : null) ?? (await fetchPublicYouTube(input.handles.youtube));
    if (yt) {
      platforms.push({
        platform: "YOUTUBE",
        handle: yt.handle ?? input.handles.youtube,
        url: yt.url,
        source: yt.source ?? "site_link",
        followers: yt.followers,
        postsPerWeek: yt.postsPerWeek,
        bio: yt.bio,
        recentHooks: yt.recentHooks ?? [],
        formatMix: yt.formatMix ?? [],
      });
    }
  }
  if (input.handles.twitter) {
    const tw = await fetchPublicMetaSnippet(input.handles.twitter, "TWITTER");
    if (tw) {
      platforms.push({
        platform: "TWITTER",
        handle: tw.handle ?? input.handles.twitter,
        url: tw.url,
        source: tw.source ?? "site_link",
        bio: tw.bio,
        recentHooks: [],
        formatMix: [],
      });
    }
  }

  // 5. Multi-screenshot visual OCR extraction (works even when OAuth isn't connected!)
  const screenshotRead = input.screenshots?.length
    ? await extractFromScreenshots(input.brandName, input.screenshots)
    : null;
  if (screenshotRead?.summary && !visualGridRead) {
    visualGridRead = screenshotRead.summary;
  }

  const realPostsDump = platforms
    .filter((p) => (p.topPosts?.length ?? 0) > 0 || p.recentHooks.length > 0)
    .map((p) => {
      const top = (p.topPosts ?? []).map((x) => `  TOP (${x.when}, ${x.format}, ${x.likes} likes, ${x.comments} comments${x.views ? `, ${x.views} views` : ""}): "${x.caption}"`).join("\n");
      const worst = (p.worstPosts ?? []).map((x) => `  LOW (${x.when}, ${x.format}, ${x.likes} likes, ${x.comments} comments${x.views ? `, ${x.views} views` : ""}): "${x.caption}"`).join("\n");
      const hooks = p.recentHooks.map((h, i) => `  #${i + 1}: "${h}"`).join("\n");
      return `${p.platform} (${p.handle}): followers=${p.followers ?? "?"}, posts/wk=${p.postsPerWeek ?? "?"}, eng=${p.engagementRate ?? "?"}%, bio="${p.bio ?? ""}", link="${p.linkInBio ?? ""}", notes="${p.notes ?? ""}"\n${top}${worst ? `\n${worst}` : ""}\nRecent hooks:\n${hooks}`;
    })
    .join("\n\n");

  const ai = await askJson(
    socialAiSchema,
    `You are a Principal Social & Brand Strategist at Untapd performing a surgical, evidence-first social audit of ${input.brandName} (${input.host}).
DO NOT write generic marketing fluff ("post consistently", "use engaging reels", "share testimonials"). Cite their ACTUAL posts, ACTUAL engagement numbers, ACTUAL bio wording, ACTUAL ad numbers, and ACTUAL visual grid observations below. If data for a channel wasn't fetched, say so honestly instead of guessing.
${HOUSE_RULES}

BRAND CONTEXT:
- Model: ${input.profile.archetype} | Ticket: ${input.profile.ticketSize} | Conversion motion: ${input.profile.salesMotion} | Geography: ${input.profile.geography}
- Website promise: ${input.websiteOneLine || input.profile.elevatorPitch || input.profile.differentiator}
- Target audience: ${input.profile.audience || "Not stated"}

LIVE PLATFORM DATA & REAL POSTS:
${realPostsDump || "No live posts fetched yet; inspect handles, notes, and screenshots below."}

${visualGridRead ? `VISUAL GRID / SCREENSHOT READ (from Vision model):\n${visualGridRead}` : ""}
${screenshotRead?.extractedMetrics.length ? `EXTRACTED FROM UPLOADED SCREENSHOTS:\n${JSON.stringify(screenshotRead.extractedMetrics)}` : ""}
${input.analyticsExport?.summaryText ? `UPLOADED ANALYTICS EXPORT:\n${input.analyticsExport.summaryText}` : ""}
${input.snapshotNotes ? `OWNER PASTED NOTES / CAPTIONS:\n${input.snapshotNotes.slice(0, 2500)}` : ""}
${paidAds ? `LIVE META ADS (LAST 30 DAYS): ${paidAds.verdict} (spend=${paidAds.spend} ${paidAds.currency}, impressions=${paidAds.impressions}, clicks=${paidAds.clicks}, ctr=${paidAds.ctr}%, activeCampaigns=${paidAds.activeCampaigns})` : ""}
${competitorIg.length ? `COMPETITOR LIVE INSTAGRAM DATA:\n${competitorIg.map((c) => `- ${c.competitor} (${c.handle}): ${c.followers} followers, ${c.postsPerWeek}/wk, ${c.engagementRate}% eng, mix=${JSON.stringify(c.formatMix)}, topHooks=${JSON.stringify(c.topHooks)}`).join("\n")}` : ""}
${input.competitors?.length ? `COMPETITOR POSITIONING:\n${input.competitors.map((c) => `- ${c.name}: "${c.says ?? ""}" | gaps: ${(c.gaps ?? []).join("; ")}`).join("\n")}` : ""}

What to deliver:
1. channelScorecard: Score EVERY relevant channel (Instagram, Facebook, LinkedIn, Paid Ads if present, YouTube if present) out of 10 with concrete "whatWorks" and "biggestLeak" citing actual numbers/posts above.
2. postAutopsy: Analyze the real posts seen above — how many posts analyzed, what % are self-promo/company news vs buyer-problem/proof content (vs Untapd's 70/20/10 standard), exact lesson from the best-performing post, exact lesson from the lowest-performing posts, and visual grid verdict.
3. consistencyGaps: Spot any mismatch between Website promise/numbers vs Instagram bio vs Facebook About vs LinkedIn headline (like different user/client counts, different positioning, or broken links).
4. bioRewrites: Ready-to-paste bio rewrites for Instagram, LinkedIn, and Facebook tailored to convert (${input.profile.salesMotion}).
5. sprint14Days: 6 specific posts over 14 days modeled directly on what beat averages in their top posts or fills their missing pillars.

Return JSON:
{
  "profileFunnelScore": 1 to 10,
  "profileFunnelDetail": "sharp verdict citing actual bio & link gaps",
  "hookScore": 1 to 10,
  "hookVerdict": "verdict citing actual hooks seen in the posts above",
  "formatVerdict": "verdict on Reels/Video vs Carousels vs Static based on real formatMix & performance",
  "funnelVerdict": "verdict on how Instagram, Facebook, and LinkedIn currently drive (or fail to drive) ${input.profile.salesMotion}",
  "pillarBalanceNote": "exact mix breakdown (e.g. X of Y posts are company updates vs buyer problems)",
  "channelScorecard": [{"channel": "Instagram", "scoreOutOf10": 4, "whatWorks": "...", "biggestLeak": "..."}],
  "postAutopsy": {"totalAnalyzed": 12, "mixSummary": "...", "bestPostLesson": "...", "worstPostLesson": "...", "visualGridVerdict": "..."},
  "consistencyGaps": [{"claimOrFact": "...", "discrepancy": "...", "fix": "..."}],
  "dominantThemes": ["themes visible in real posts"],
  "missingPillars": ["3 specific pillars missing from their feed"],
  "recommendedCadence": [{"platform": "LinkedIn", "role": "...", "frequency": "3x/week", "bestFormats": ["Carousel", "Founder text"]}],
  "competitorBenchmark": [{"competitor": "name", "whatTheyDoBetter": "citing numbers/hooks if available", "gapYouCanOwn": "specific territory"}],
  "bioRewrites": [{"platform": "Instagram", "current": "actual current bio or 'Not set'", "rewritten": "ready-to-paste bio under 150 chars with Who + Proof + CTA"}],
  "sprint14Days": [{"day": "Day 1", "platform": "INSTAGRAM|LINKEDIN|FACEBOOK", "format": "CAROUSEL|STILL_IMAGE|SHORT_VIDEO", "hook": "specific hook built from winning topics/gaps", "pillar": "pillar name"}]
}`,
    { job: "think", maxTokens: 3800, temperature: 0.35, effort: "medium" },
  ).catch(() => ({
    profileFunnelScore: 5,
    profileFunnelDetail: "Bios and profile links need sharper buyer positioning and a single conversion CTA.",
    hookScore: 5,
    hookVerdict: "Open with buyer problems or proof numbers instead of company announcements.",
    formatVerdict: "Shift effort toward short video/Reels and proof-led carousels.",
    funnelVerdict: "Connect profiles to tracked Untapd links instead of generic homepages.",
    pillarBalanceNote: "Over-indexed on announcements; add buyer-pain and proof series.",
    channelScorecard: [],
    postAutopsy: undefined,
    consistencyGaps: [],
    dominantThemes: [],
    missingPillars: ["Buyer Problem Explainers", "Proof & Client Outcomes", "Founder Point of View"],
    recommendedCadence: [],
    competitorBenchmark: [],
    bioRewrites: [],
    sprint14Days: [],
  }));

  const expected = ARCHETYPE_EXPECTED_CHANNELS[input.profile.archetype] ?? ["INSTAGRAM", "LINKEDIN", "FACEBOOK"];
  const activeSet = new Set(platforms.map((p) => p.platform));
  const missingCore = expected.filter((c) => !activeSet.has(c));
  const siteLinkedSet = new Set(
    input.websiteSocialLinks.flatMap((u) => {
      const l = u.toLowerCase();
      return [
        l.includes("instagram.com") ? "INSTAGRAM" : "",
        l.includes("linkedin.com") ? "LINKEDIN" : "",
        l.includes("youtube.com") ? "YOUTUBE" : "",
        l.includes("twitter.com") || l.includes("x.com") ? "TWITTER" : "",
        l.includes("facebook.com") ? "FACEBOOK" : "",
      ].filter(Boolean);
    }),
  );

  const ig = platforms.find((p) => p.platform === "INSTAGRAM");
  const fb = platforms.find((p) => p.platform === "FACEBOOK");
  const yt = platforms.find((p) => p.platform === "YOUTUBE");
  const cadenceBest = ig?.postsPerWeek ?? fb?.postsPerWeek ?? yt?.postsPerWeek;
  const hasRealPosts = platforms.some((p) => (p.topPosts?.length ?? 0) > 0 || p.recentHooks.length > 0) || !!input.snapshotNotes || !!input.screenshots?.length || !!input.analyticsExport;

  const sections: Section[] = [];
  const sec = (id: string, title: string, about: string, checks: Check[]) => sections.push({ id, title, about, score: scoreChecks(checks), checks });

  sec("presence", "Channel-Market Fit", `Whether ${input.brandName} is active and connected where buyers look.`, [
    {
      id: "core-channels",
      title: "Priority platforms active for your model",
      status: missingCore.length === 0 ? "pass" : platforms.length > 0 ? "warn" : "fail",
      impact: "high",
      value: platforms.map((p) => p.platform).join(", ") || "None",
      detail: missingCore.length === 0
        ? `Present on all priority channels (${expected.join(", ")}).`
        : `Missing priority channel(s) for ${input.profile.archetype}: ${missingCore.join(", ")}.`,
      fix: missingCore.length ? `Activate ${missingCore.join(" and ")} for your ${input.profile.salesMotion.toLowerCase().replace(/_/g, " ")} funnel.` : undefined,
    },
    {
      id: "site-crosslink",
      title: "Website links out to active social profiles",
      status: siteLinkedSet.size >= Math.max(1, platforms.length) ? "pass" : siteLinkedSet.size > 0 ? "warn" : "fail",
      impact: "medium",
      value: `${siteLinkedSet.size} linked`,
      detail: siteLinkedSet.size ? `Website links to ${[...siteLinkedSet].join(", ")}.` : "No social links found on website.",
      fix: siteLinkedSet.size < platforms.length ? "Add every active social channel to the website header/footer." : undefined,
    },
  ]);

  sec("funnel", "Profile, Bio & Attribution", "Whether profiles convert visitors and track clicks back to Untapd.", [
    {
      id: "bio-clarity",
      title: "Bio states buyer outcome + proof",
      status: ai.profileFunnelScore >= 7 ? "pass" : ai.profileFunnelScore >= 5 ? "warn" : "fail",
      impact: "high",
      value: `${ai.profileFunnelScore}/10`,
      detail: ai.profileFunnelDetail,
      fix: ai.profileFunnelScore < 7 ? "Apply the rewritten bios below so strangers know who it is for in 3 seconds." : undefined,
    },
    {
      id: "link-in-bio",
      title: "Tracked conversion link in bio",
      status: ig?.linkInBio || fb?.linkInBio ? ((ig?.linkInBio || fb?.linkInBio || "").includes("/l/") || /book|demo|apply|wa\.me/i.test(ig?.linkInBio || fb?.linkInBio || "") ? "pass" : "warn") : "fail",
      impact: "high",
      value: ig?.linkInBio || fb?.linkInBio || "Untracked",
      detail: ig?.linkInBio || fb?.linkInBio ? `Profile links to ${ig?.linkInBio || fb?.linkInBio}.` : "No tracked conversion link found in Instagram or Facebook bio.",
      fix: "Point every social bio to a tracked Untapd link (/l/...) leading straight to your form, booking, or WhatsApp offer.",
    },
  ]);

  sec("content", "Post Autopsy & Visual Grid", "Real post hooks, content mix ratios, and visual consistency across feeds.", [
    {
      id: "hook-strength",
      title: "Opening hooks earn attention",
      status: !hasRealPosts ? "info" : ai.hookScore >= 7 ? "pass" : ai.hookScore >= 5 ? "warn" : "fail",
      impact: "high",
      value: hasRealPosts ? `${ai.hookScore}/10` : "Needs live posts",
      detail: hasRealPosts ? ai.hookVerdict : "Connect Instagram/Facebook or attach screenshots/CSV export to score real post hooks.",
      fix: ai.hookScore < 7 ? "Lead line 1 with buyer tension, proof numbers, or a real situation instead of company updates." : undefined,
    },
    {
      id: "pillar-balance",
      title: "Content mix (70% buyer problem / 20% proof / 10% news)",
      status: !hasRealPosts ? "info" : ai.missingPillars.length <= 1 ? "pass" : "warn",
      impact: "high",
      detail: ai.pillarBalanceNote || ai.postAutopsy?.mixSummary || `Missing pillars: ${ai.missingPillars.join(", ")}.`,
      fix: ai.missingPillars.length ? `Shift cadence toward ${ai.missingPillars.slice(0, 2).join(" and ")}.` : undefined,
    },
    {
      id: "visual-grid",
      title: "Visual grid cohesion",
      status: !visualGridRead ? "info" : /clashing|inconsistent|improvised|multiple/i.test(visualGridRead) ? "warn" : "pass",
      impact: "medium",
      detail: visualGridRead || "Connect Instagram or upload feed screenshots to audit visual consistency.",
      fix: visualGridRead && /clashing|inconsistent|improvised|multiple/i.test(visualGridRead) ? "Lock 2–3 branded creative templates using your Brand Kit palette and typography." : undefined,
    },
  ]);

  sec("cadence", "Cadence, Engagement & Ads", "Measured publishing frequency, engagement, and paid ad efficiency.", [
    {
      id: "posting-rhythm",
      title: "Publishing cadence (3+/week)",
      status: cadenceBest === undefined ? "info" : cadenceBest >= 3 ? "pass" : cadenceBest >= 1 ? "warn" : "fail",
      impact: "high",
      value: cadenceBest !== undefined ? `${cadenceBest}/week` : "Not measured",
      detail: cadenceBest !== undefined ? `Measured recent pace is ${cadenceBest} posts/week.` : "Connect Instagram/Facebook or upload an export to measure cadence.",
      fix: cadenceBest !== undefined && cadenceBest < 3 ? "Run the 14-day sprint below to lock in a steady 3x/week rhythm." : undefined,
    },
    {
      id: "engagement-health",
      title: "Follower engagement rate",
      status: ig?.engagementRate === undefined ? "info" : ig.engagementRate >= 2.0 ? "pass" : ig.engagementRate >= 0.8 ? "warn" : "fail",
      impact: "high",
      value: ig?.engagementRate !== undefined ? `${ig.engagementRate}%` : "Not measured",
      detail: ig?.engagementRate !== undefined
        ? `Instagram engagement averages ${ig.engagementRate}% across ${ig.followers?.toLocaleString("en-IN") ?? 0} followers.`
        : "Connect Instagram for live follower engagement rates.",
      fix: ig?.engagementRate !== undefined && ig.engagementRate < 2.0 ? "Replicate the hook style of your top-performing posts and reply to comments in the first hour." : undefined,
    },
    ...(paidAds
      ? [
          {
            id: "meta-ads",
            title: "Meta ad spend efficiency (30d)",
            status: (paidAds.spend === 0 ? "info" : paidAds.ctr >= 1.0 ? "pass" : paidAds.ctr >= 0.5 ? "warn" : "fail") as Check["status"],
            impact: "high" as const,
            value: `${paidAds.currency} ${paidAds.spend.toLocaleString("en-IN")} · ${paidAds.ctr}% CTR`,
            detail: paidAds.verdict,
            fix: paidAds.spend > 0 && paidAds.ctr < 1.0 ? "Pause low-CTR ad sets and test 3 problem-led hooks from Brand Strategy." : undefined,
          },
        ]
      : []),
  ]);

  const scoredSections = sections.filter((s) => s.checks.some((c) => c.status !== "info"));
  const score = scoredSections.length ? Math.round(scoredSections.reduce((s, x) => s + x.score, 0) / scoredSections.length) : 55;

  const { summary, fixes } = await summarise(`${input.brandName} social presence`, score, sections, "a senior social growth strategist");

  return {
    kind: "social",
    host: input.host,
    brandName: input.brandName,
    checkedAt: new Date().toISOString(),
    score,
    summary,
    sections,
    topFixes: fixes,
    platforms,
    channelScorecard: ai.channelScorecard.length ? ai.channelScorecard : undefined,
    postAutopsy: ai.postAutopsy,
    paidAdsSummary: paidAds,
    consistencyGaps: ai.consistencyGaps.length ? ai.consistencyGaps : undefined,
    contentDna: {
      dominantThemes: ai.dominantThemes.map(tidy),
      missingPillars: ai.missingPillars.map(tidy),
      hookVerdict: tidy(ai.hookVerdict),
      formatVerdict: tidy(ai.formatVerdict),
      funnelVerdict: tidy(ai.funnelVerdict),
      recommendedCadence: ai.recommendedCadence,
    },
    competitorBenchmark: ai.competitorBenchmark.length ? ai.competitorBenchmark : undefined,
    bioRewrites: ai.bioRewrites,
    sprint14Days: ai.sprint14Days.slice(0, 8),
  };
}
