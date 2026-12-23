import "server-only";
import { z } from "zod";
import { askJson, HOUSE_RULES, tidy } from "@/lib/ai";
import { prisma, withDbRetry } from "@/lib/prisma";
import type { BrandReport, BranchReport, SeoReport, SocialReport } from "@/lib/audit/types";
import {
  ARCHETYPES,
  ARCHETYPE_LABEL,
  BRAND_STAGES,
  MOTION_LABEL,
  SALES_MOTIONS,
  STAGE_LABEL,
  type Answers,
  type BrandProfile,
  type BrandStrategy,
  type Brief,
  type CompetitorRead,
  type GtmPlan,
  type PostStats,
  type ScanSummary,
} from "@/lib/types";

/** Extracts clean social handles/links from URLs discovered on a website. */
export function extractSocialHandles(urls: string[]): BrandProfile["socialHandles"] {
  const out: BrandProfile["socialHandles"] = {};
  for (const raw of urls) {
    try {
      const u = new URL(raw);
      const host = u.host.replace(/^www\./, "").toLowerCase();
      const parts = u.pathname.split("/").filter(Boolean);
      if (!parts.length) continue;
      if (host === "instagram.com" && !out.instagram && !["p", "reel", "explore", "stories"].includes(parts[0].toLowerCase())) {
        out.instagram = `@${parts[0].replace(/^@/, "")}`;
      } else if (host === "linkedin.com" && !out.linkedin) {
        out.linkedin = u.href;
      } else if ((host === "youtube.com" || host === "youtu.be") && !out.youtube) {
        out.youtube = u.href;
      } else if ((host === "twitter.com" || host === "x.com") && !out.twitter) {
        out.twitter = `@${parts[0].replace(/^@/, "")}`;
      } else if (host === "facebook.com" && !out.facebook) {
        out.facebook = u.href;
      }
    } catch {
      // Ignore malformed URLs
    }
  }
  return out;
}

const profileSchema = z.object({
  archetype: z.enum(ARCHETYPES).catch("B2B_SERVICE"),
  stage: z.enum(BRAND_STAGES).catch("EARLY_TRACTION"),
  salesMotion: z.enum(SALES_MOTIONS).catch("BOOK_CALL_DEMO"),
  ticketSize: z.string().trim().catch("Not stated on site"),
  geography: z.string().trim().catch("Not stated on site"),
  monthlyBudget: z.string().trim().catch("Not set yet"),
  bottleneck: z.string().trim().catch("Unclear differentiation and weak conversion path"),
  differentiator: z.string().trim().catch(""),
});

/** Infers the commercial BrandProfile from a brand's brief, scan, and optional onboarding answers. */
export async function inferBrandProfile(input: {
  brief: Brief;
  socials?: string[];
  siteText?: string;
  answers?: Answers | null;
}): Promise<BrandProfile> {
  const handles = extractSocialHandles(input.socials ?? []);
  const raw = await askJson(
    profileSchema,
    `Classify this company's commercial model so every marketing audit, brand strategy, and GTM plan fits its exact reality.
${HOUSE_RULES}

Company: ${input.brief.name}
What they do: ${input.brief.oneLine}
Sells: ${input.brief.sells.join("; ")}
Audience: ${input.brief.audience}
Gaps found: ${input.brief.gaps.map((g) => `${g.title} (${g.detail})`).join("; ")}
${input.answers ? `Goal: ${input.answers.goal}. Last win: ${input.answers.lastWin}. Objection: ${input.answers.objection}.` : ""}
Site excerpt: ${(input.siteText ?? "").slice(0, 2600)}

Archetypes:
- B2B_SERVICE: agencies, consultancies, IT/advisory, B2B contractors
- D2C_BRAND: consumer products, ecommerce, food/beauty/apparel brands
- LOCAL_MULTI_BRANCH: clinics, salons, restaurants, retail stores, physical outlets or local services
- SAAS_TECH: software, SaaS, AI tools, mobile apps
- MARKETPLACE_COMMUNITY: two-sided marketplaces, creator communities, events, media

Return JSON:
{
  "archetype": "B2B_SERVICE|D2C_BRAND|LOCAL_MULTI_BRANCH|SAAS_TECH|MARKETPLACE_COMMUNITY",
  "stage": "PRE_LAUNCH|EARLY_TRACTION|SCALING|REBRANDING",
  "salesMotion": "BOOK_CALL_DEMO|DIRECT_CHECKOUT|WHATSAPP_DM|WALK_IN_FOOTFALL|PARTNERSHIP_ENTERPRISE",
  "ticketSize": "estimated price/AOV/deal size from site, or 'Not stated on site'",
  "geography": "cities, country, or global reach stated on site",
  "monthlyBudget": "Conservative / Bootstrapped unless stated",
  "bottleneck": "the #1 growth leak visible from their site and gaps, in one crisp sentence",
  "differentiator": "their strongest real point of difference from the site proof, in one sentence"
}`,
    { job: "think", maxTokens: 900, temperature: 0.2 },
  ).catch(() => ({
    archetype: "B2B_SERVICE" as const,
    stage: "EARLY_TRACTION" as const,
    salesMotion: "BOOK_CALL_DEMO" as const,
    ticketSize: "Not stated on site",
    geography: "Not stated on site",
    monthlyBudget: "Not set yet",
    bottleneck: input.brief.gaps[0]?.title ?? "Unclear positioning and funnel conversion",
    differentiator: input.brief.proof[0]?.claim ?? input.brief.oneLine,
  }));

  return {
    archetype: raw.archetype,
    stage: raw.stage,
    salesMotion: raw.salesMotion,
    ticketSize: tidy(raw.ticketSize || "Not stated on site"),
    geography: tidy(raw.geography || "Not stated on site"),
    monthlyBudget: tidy(raw.monthlyBudget || "Not set yet"),
    bottleneck: tidy(raw.bottleneck || "Unclear differentiation"),
    differentiator: tidy(raw.differentiator || input.brief.oneLine),
    socialHandles: handles,
    updatedAt: new Date().toISOString(),
  };
}

export interface BrandBrain {
  workspaceId: string;
  name: string;
  websiteUrl: string | null;
  brief: Brief | null;
  answers: Answers | null;
  scan: ScanSummary | null;
  profile: BrandProfile;
  strategy: BrandStrategy | null;
  gtm: GtmPlan | null;
  brandKit: {
    businessName: string;
    elevatorPitch: string;
    targetAudience: string | null;
    palette: string[];
    fonts: string[];
  } | null;
  preferences: {
    language: string;
    avoidWords: string[];
    primaryLocations: string[];
  } | null;
  competitors: {
    id: string;
    name: string;
    url: string;
    read: CompetitorRead | null;
  }[];
  branches: {
    id: string;
    name: string;
    city: string;
    address: string | null;
    phone: string | null;
    pageUrl: string | null;
    gbpUrl: string | null;
    instagramHandle: string | null;
    rating: number | null;
    reviewCount: number | null;
    reviewNotes: string | null;
    score: number | null;
  }[];
  latestReports: {
    seo?: { id: string; score: number; summary: string; data: SeoReport };
    brand?: { id: string; score: number; summary: string; data: BrandReport };
    social?: { id: string; score: number; summary: string; data: SocialReport };
    branch?: { id: string; score: number; summary: string; data: BranchReport };
  };
  performance30d: {
    postsPublished: number;
    linkClicks: number;
    leadsTotal: number;
    leadsWon: number;
    leadsLost: number;
    wonRevenue: number;
    adSpend: number;
    topSources: { source: string; leads: number; won: number }[];
    topPosts: { headline: string; platform: string; format: string; views: number; engagements: number }[];
    lossNotes: string[];
  };
  promptContext: string;
}

/** Assembles the complete, live intelligence graph for a workspace so every AI strategist works from full brand truth. */
export async function buildBrandBrain(workspaceId: string): Promise<BrandBrain> {
  const since = new Date(Date.now() - 30 * 86_400_000);
  const [w, competitors, branches, reports, posts, leads, clicks, metrics] = await withDbRetry(() =>
    Promise.all([
      prisma.workspace.findUniqueOrThrow({
        where: { id: workspaceId },
        include: { brandKit: { omit: { logoData: true } }, preferences: true },
      }),
      prisma.competitor.findMany({ where: { workspaceId }, orderBy: { createdAt: "desc" }, take: 8 }),
      prisma.branch.findMany({ where: { workspaceId }, orderBy: { createdAt: "asc" }, take: 30 }),
      prisma.report.findMany({ where: { workspaceId }, orderBy: { createdAt: "desc" }, take: 20 }),
      prisma.post.findMany({
        where: { workspaceId, status: "PUBLISHED", publishedAt: { gte: since } },
        select: { headline: true, platform: true, format: true, analytics: true },
        take: 40,
      }),
      prisma.lead.findMany({
        where: { workspaceId, createdAt: { gte: since } },
        select: { stage: true, value: true, source: true, notes: true, link: { select: { source: true } } },
        take: 200,
      }),
      prisma.linkClick.count({ where: { link: { workspaceId }, createdAt: { gte: since } } }),
      prisma.metricEntry.findMany({ where: { workspaceId, date: { gte: since } }, select: { spend: true } }),
    ]),
  );

  const brief = (w.brief as unknown as Brief | null) ?? null;
  const answers = (w.answers as unknown as Answers | null) ?? null;
  const scan = (w.scan as unknown as ScanSummary | null) ?? null;
  const savedProfile = (w.brandProfile as unknown as BrandProfile | null) ?? null;
  const strategy = (w.brandStrategy as unknown as BrandStrategy | null) ?? null;
  const gtm = (w.gtmPlan as unknown as GtmPlan | null) ?? null;

  let defaultProfile: BrandProfile;
  if (savedProfile) {
    defaultProfile = savedProfile;
  } else if (brief) {
    defaultProfile = await inferBrandProfile({
      brief,
      socials: scan?.socials ?? [],
      siteText: scan?.text ?? "",
      answers,
    });
    if (branches.length > 0 && defaultProfile.archetype !== "LOCAL_MULTI_BRANCH") {
      defaultProfile.archetype = "LOCAL_MULTI_BRANCH";
    }
    await prisma.workspace.update({
      where: { id: workspaceId },
      data: { brandProfile: JSON.parse(JSON.stringify(defaultProfile)) },
    }).catch(() => {});
  } else {
    defaultProfile = {
      archetype: branches.length > 0 ? "LOCAL_MULTI_BRANCH" : "B2B_SERVICE",
      stage: "EARLY_TRACTION",
      salesMotion: branches.length > 0 ? "WALK_IN_FOOTFALL" : "BOOK_CALL_DEMO",
      ticketSize: "Not specified",
      geography: w.preferences?.primaryLocations.join(", ") || "Not specified",
      monthlyBudget: "Not specified",
      bottleneck: "Need sharper positioning and steady demand",
      differentiator: w.brandKit?.elevatorPitch ?? "",
      socialHandles: extractSocialHandles(scan?.socials ?? []),
    };
  }

  const latestReports: BrandBrain["latestReports"] = {};
  for (const r of reports) {
    const data = r.data as unknown as SeoReport | BrandReport | SocialReport | BranchReport;
    if (r.kind === "seo" && !latestReports.seo) latestReports.seo = { id: r.id, score: r.score, summary: data.summary, data: data as SeoReport };
    if (r.kind === "brand" && !latestReports.brand) latestReports.brand = { id: r.id, score: r.score, summary: data.summary, data: data as BrandReport };
    if (r.kind === "social" && !latestReports.social) latestReports.social = { id: r.id, score: r.score, summary: data.summary, data: data as SocialReport };
    if (r.kind === "branch" && !latestReports.branch) latestReports.branch = { id: r.id, score: r.score, summary: data.summary, data: data as BranchReport };
  }

  const bySource = new Map<string, { leads: number; won: number }>();
  let leadsWon = 0;
  let leadsLost = 0;
  let wonRevenue = 0;
  const lossNotes: string[] = [];
  for (const l of leads) {
    const src = (l.link?.source ?? l.source).trim();
    const cur = bySource.get(src) ?? { leads: 0, won: 0 };
    cur.leads++;
    if (l.stage === "WON") {
      leadsWon++;
      cur.won++;
      wonRevenue += l.value ?? 0;
    }
    if (l.stage === "LOST") {
      leadsLost++;
      if (l.notes) lossNotes.push(l.notes.slice(0, 140));
    }
    bySource.set(src, cur);
  }

  const topPosts = posts
    .map((p) => {
      const s = p.analytics as unknown as PostStats | null;
      const eng = (s?.likes ?? 0) + (s?.comments ?? 0) + (s?.reposts ?? 0);
      return { headline: p.headline, platform: p.platform, format: p.format, views: s?.views ?? 0, engagements: eng };
    })
    .sort((a, b) => b.engagements - a.engagements || b.views - a.views)
    .slice(0, 5);

  const adSpend = metrics.reduce((sum, m) => sum + (m.spend ?? 0), 0);
  const topSources = [...bySource].map(([source, v]) => ({ source, ...v })).sort((a, b) => b.won - a.won || b.leads - a.leads).slice(0, 6);

  const name = w.brandKit?.businessName || brief?.name || w.name;
  const compLines = competitors.map((c) => {
    const r = c.read as unknown as CompetitorRead | null;
    return r ? `- ${c.name} (${c.url}): Promise="${r.says}" | Strengths=${r.strengths.join("; ")} | Gaps=${r.gaps.join("; ")} | Counter="${r.answer}"` : `- ${c.name} (${c.url})`;
  });

  const soc = latestReports.social?.data;
  const socialDetailBlock = soc
    ? [
        `SOCIAL AUDIT (${soc.score}/100): ${soc.summary}`,
        soc.channelScorecard?.length
          ? `CHANNEL SCORECARD:\n${soc.channelScorecard.map((c) => `- ${c.channel}: ${c.scoreOutOf10}/10 | Works: ${c.whatWorks} | Leak: ${c.biggestLeak}`).join("\n")}`
          : "",
        soc.postAutopsy
          ? `POST AUTOPSY (${soc.postAutopsy.totalAnalyzed} posts): Mix=${soc.postAutopsy.mixSummary} | Best post lesson=${soc.postAutopsy.bestPostLesson} | Weak post lesson=${soc.postAutopsy.worstPostLesson} | Visual grid=${soc.postAutopsy.visualGridVerdict}`
          : "",
        soc.paidAdsSummary ? `META PAID ADS (30d): ${soc.paidAdsSummary.verdict}` : "",
        soc.platforms.length
          ? `LIVE PLATFORM SNAPSHOTS:\n${soc.platforms.map((p) => `- ${p.platform} (${p.handle}): followers=${p.followers ?? "?"}, posts/wk=${p.postsPerWeek ?? "?"}, eng=${p.engagementRate ?? "?"}%, bio="${p.bio ?? ""}", topPosts=${JSON.stringify((p.topPosts ?? []).slice(0, 2))}`).join("\n")}`
          : "",
        soc.consistencyGaps?.length
          ? `BIO/CLAIM DISCREPANCIES:\n${soc.consistencyGaps.map((g) => `- ${g.claimOrFact}: ${g.discrepancy} -> Fix: ${g.fix}`).join("\n")}`
          : "",
        soc.competitorBenchmark?.length
          ? `COMPETITOR SOCIAL BENCHMARK:\n${soc.competitorBenchmark.map((b) => `- ${b.competitor}: ${b.whatTheyDoBetter} | Gap to own: ${b.gapYouCanOwn}`).join("\n")}`
          : "",
      ].filter(Boolean).join("\n")
    : "";

  const auditLines = [
    latestReports.brand && `- Brand Audit (${latestReports.brand.score}/100): ${latestReports.brand.summary} Top fixes: ${latestReports.brand.data.topFixes.slice(0, 3).map((f) => f.title).join("; ")}`,
    latestReports.branch && `- Branch Audit (${latestReports.branch.score}/100): ${latestReports.branch.summary} Top fixes: ${latestReports.branch.data.topFixes.slice(0, 3).map((f) => f.title).join("; ")}`,
    latestReports.seo && `- SEO Audit (${latestReports.seo.score}/100): ${latestReports.seo.summary} Keyword gaps: ${latestReports.seo.data.keywords.ideas.filter((k) => !k.covered).slice(0, 4).map((k) => k.keyword).join(", ")}`,
  ].filter(Boolean);

  const promptContext = [
    `BRAND: ${name}${w.websiteUrl ? ` (${w.websiteUrl})` : ""}`,
    `WHAT THEY DO: ${w.brandKit?.elevatorPitch || brief?.oneLine || "Not provided"}`,
    `BUYERS: ${w.brandKit?.targetAudience || brief?.audience || "Not provided"}`,
    brief?.sells.length ? `PRODUCTS/SERVICES: ${brief.sells.join("; ")}` : "",
    `BUSINESS MODEL: ${ARCHETYPE_LABEL[defaultProfile.archetype]} | Stage: ${STAGE_LABEL[defaultProfile.stage]} | Conversion motion: ${MOTION_LABEL[defaultProfile.salesMotion]}`,
    `COMMERCIALS: Ticket size=${defaultProfile.ticketSize} | Geography=${defaultProfile.geography} | Monthly budget=${defaultProfile.monthlyBudget}`,
    `CORE BOTTLENECK: ${defaultProfile.bottleneck}`,
    defaultProfile.differentiator ? `DIFFERENTIATOR: ${defaultProfile.differentiator}` : "",
    answers ? `OWNER INPUTS: Goal="${answers.goal}${answers.goalTarget ? ` (${answers.goalTarget})` : ""}" | Last win="${answers.lastWin}" | Buyer objection="${answers.objection}" | Hours="${answers.hours}" | Channels=${answers.channels.join(", ")}` : "",
    brief?.proof.length ? `VERIFIED PROOF FROM SITE:\n${brief.proof.map((p, i) => `${i + 1}. ${p.claim} — "${p.quote}" (${p.page})`).join("\n")}` : "",
    brief?.gaps.length ? `SITE GAPS:\n${brief.gaps.map((g) => `- ${g.title}: ${g.detail}`).join("\n")}` : "",
    compLines.length ? `COMPETITORS:\n${compLines.join("\n")}` : "",
    branches.length ? `BRANCHES (${branches.length}):\n${branches.map((b) => `- ${b.name} (${b.city})${b.rating ? ` ★${b.rating} (${b.reviewCount ?? 0} reviews)` : ""}${b.score !== null ? ` [Score ${b.score}/100]` : ""}${b.reviewNotes ? ` Notes: ${b.reviewNotes}` : ""}`).join("\n")}` : "",
    socialDetailBlock,
    auditLines.length ? `OTHER AUDITS:\n${auditLines.join("\n")}` : "",
    strategy ? `CURRENT POSITIONING: ${strategy.positioning.statement}\nPILLARS: ${strategy.messaging.pillars.map((p) => p.name).join(", ")}` : "",
    `LAST 30 DAYS PERFORMANCE: ${posts.length} posts published, ${clicks} tracked link clicks, ${leads.length} leads (${leadsWon} won worth ${wonRevenue}, ${leadsLost} lost), ad spend=${adSpend}`,
    lossNotes.length ? `REASONS LEADS LOST: ${lossNotes.slice(0, 4).join(" | ")}` : "",
  ].filter(Boolean).join("\n\n");

  return {
    workspaceId,
    name,
    websiteUrl: w.websiteUrl,
    brief,
    answers,
    scan,
    profile: defaultProfile,
    strategy,
    gtm,
    brandKit: w.brandKit
      ? {
          businessName: w.brandKit.businessName,
          elevatorPitch: w.brandKit.elevatorPitch,
          targetAudience: w.brandKit.targetAudience,
          palette: w.brandKit.palette,
          fonts: w.brandKit.fonts,
        }
      : null,
    preferences: w.preferences
      ? {
          language: w.preferences.language,
          avoidWords: w.preferences.avoidWords,
          primaryLocations: w.preferences.primaryLocations,
        }
      : null,
    competitors: competitors.map((c) => ({
      id: c.id,
      name: c.name,
      url: c.url,
      read: (c.read as unknown as CompetitorRead | null) ?? null,
    })),
    branches: branches.map((b) => ({
      id: b.id,
      name: b.name,
      city: b.city,
      address: b.address,
      phone: b.phone,
      pageUrl: b.pageUrl,
      gbpUrl: b.gbpUrl,
      instagramHandle: b.instagramHandle,
      rating: b.rating,
      reviewCount: b.reviewCount,
      reviewNotes: b.reviewNotes,
      score: b.score,
    })),
    latestReports,
    performance30d: {
      postsPublished: posts.length,
      linkClicks: clicks,
      leadsTotal: leads.length,
      leadsWon,
      leadsLost,
      wonRevenue,
      adSpend,
      topSources,
      topPosts,
      lossNotes,
    },
    promptContext,
  };
}
