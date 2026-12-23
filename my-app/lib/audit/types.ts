// Shapes of a saved audit. Plain data, so the report page, the PDF and the server all read the same thing.

export type CheckStatus = "pass" | "warn" | "fail" | "info";
export type Impact = "high" | "medium" | "low";

export interface Check {
  id: string;
  title: string;
  status: CheckStatus;
  impact: Impact;
  /** What we found, in plain words. */
  detail: string;
  /** What to do about it. */
  fix?: string;
  /** Pages it applies to, as paths. */
  pages?: string[];
  /** A short measured value, like "2.4 s" or "38 of 40". */
  value?: string;
}

export interface Section {
  id: string;
  title: string;
  /** One line on what this part covers. */
  about: string;
  score: number;
  checks: Check[];
}

export interface Fix {
  title: string;
  why: string;
  how: string;
  impact: Impact;
  section: string;
}

// ---- SEO ----

export interface SeoPageRow {
  path: string;
  url: string;
  status: number;
  title: string;
  description: string;
  h1: string;
  words: number;
  ms: number;
  kb: number;
  focus?: string;
}

export interface KeywordIdea {
  keyword: string;
  intent: "find" | "compare" | "buy" | "local";
  covered: boolean;
  where: string;
  suggestion: string;
}

export interface SpeedResult {
  performance?: number;
  seo?: number;
  accessibility?: number;
  bestPractices?: number;
  lcp?: number; // ms
  cls?: number;
  tbt?: number; // ms
  fcp?: number; // ms
  /** Real-visitor numbers from Chrome, when Google has enough of them. */
  field?: { lcp?: number; inp?: number; cls?: number; verdict?: string };
}

export interface SeoReport {
  kind: "seo";
  url: string;
  host: string;
  checkedAt: string;
  score: number;
  summary: string;
  sections: Section[];
  topFixes: Fix[];
  pages: SeoPageRow[];
  keywords: { phrases: { phrase: string; count: number }[]; ideas: KeywordIdea[] };
  speed: SpeedResult | null;
  robots: { found: boolean; aiBots: { bot: string; owner: string; allowed: boolean }[]; sitemaps: string[] };
  sitemap: { found: boolean; urls: number; checked: number; broken: number; newest?: string };
  offPage: { domainAge?: string; pageRank?: number; socials: string[]; wikidata?: string };
  contactedAt?: string;
}

// ---- Brand ----

export interface InstagramPost {
  id: string;
  type: string;
  caption: string;
  likes: number;
  comments: number;
  when: string;
  link: string;
  /** Small JPEG as a data URL, kept so the report still shows it after Instagram's own links expire. */
  thumb?: string;
}

export interface InstagramSnapshot {
  username: string;
  name?: string;
  bio?: string;
  website?: string;
  followers: number;
  following: number;
  posts: number;
  picture?: string;
  perWeek: number;
  engagement: number; // percent
  avgLikes: number;
  avgComments: number;
  mix: { type: string; share: number }[];
  bestDay?: string;
  bestHour?: string;
  hashtags: { tag: string; count: number }[];
  recent: InstagramPost[];
  top: InstagramPost[];
  colours: string[];
}

export interface BrandIdentity {
  name: string;
  logo?: string; // data URL
  colours: string[];
  fonts: string[];
  pictures: string[]; // data URLs, small
  proof: { figure: string; context: string }[];
  socials: string[];
}

export interface BrandReading {
  promise: string;
  audience: string;
  tone: string;
  clarity: number;
  strengths: string[];
  gaps: string[];
  visual?: string;
  themes?: string[];
  audienceFromPosts?: string;
}

export interface Strategy {
  positioning: string;
  pillars: { name: string; why: string; ideas: string[] }[];
  thirtyDays: { week: string; focus: string; actions: string[] }[];
  quickWins: string[];
}

export interface BrandReport {
  kind: "brand";
  url: string;
  host: string;
  instagram?: string;
  checkedAt: string;
  score: number;
  summary: string;
  sections: Section[];
  topFixes: Fix[];
  identity: BrandIdentity;
  reading: BrandReading;
  social: InstagramSnapshot | null;
  socialNote?: string;
  strategy: Strategy | null;
  competitive?: {
    differentiationScore: number;
    vsCompetitors: string;
    trustSignals: string[];
    missingTrust: string[];
    objectionGaps: string[];
  };
  contactedAt?: string;
}

// ---- Social ----

export interface SocialPostSample {
  caption: string;
  format: string;
  likes: number;
  comments: number;
  shares?: number;
  reach?: number;
  views?: number;
  when: string;
  link?: string;
}

export interface SocialPlatformSnapshot {
  platform: "INSTAGRAM" | "LINKEDIN" | "YOUTUBE" | "TWITTER" | "FACEBOOK";
  handle: string;
  url?: string;
  source: "oauth_api" | "public_feed" | "snapshot_input" | "site_link" | "csv_export";
  followers?: number;
  postsPerWeek?: number;
  engagementRate?: number;
  bio?: string;
  linkInBio?: string;
  recentHooks: string[];
  formatMix: { format: string; share: number }[];
  topPosts?: SocialPostSample[];
  worstPosts?: SocialPostSample[];
  visualGridRead?: string;
  contentBreakdown?: { category: string; sharePct: number }[];
  notes?: string;
}

export interface SocialReport {
  kind: "social";
  host: string;
  brandName: string;
  checkedAt: string;
  score: number;
  summary: string;
  sections: Section[];
  topFixes: Fix[];
  platforms: SocialPlatformSnapshot[];
  channelScorecard?: {
    channel: string;
    scoreOutOf10: number;
    whatWorks: string;
    biggestLeak: string;
  }[];
  postAutopsy?: {
    totalAnalyzed: number;
    mixSummary: string;
    bestPostLesson: string;
    worstPostLesson: string;
    visualGridVerdict: string;
  };
  paidAdsSummary?: {
    spend: number;
    currency: string;
    impressions: number;
    clicks: number;
    ctr: number;
    cpc: number;
    activeCampaigns: number;
    verdict: string;
  };
  consistencyGaps?: {
    claimOrFact: string;
    discrepancy: string;
    fix: string;
  }[];
  contentDna: {
    dominantThemes: string[];
    missingPillars: string[];
    hookVerdict: string;
    formatVerdict: string;
    funnelVerdict: string;
    recommendedCadence: { platform: string; role: string; frequency: string; bestFormats: string[] }[];
  };
  competitorBenchmark?: {
    competitor: string;
    whatTheyDoBetter: string;
    gapYouCanOwn: string;
  }[];
  bioRewrites: { platform: string; current: string; rewritten: string }[];
  sprint14Days: { day: string; platform: string; format: string; hook: string; pillar: string }[];
  contactedAt?: string;
}

// ---- Branch / Local ----

export interface BranchAuditItem {
  id?: string;
  name: string;
  city: string;
  address?: string;
  phone?: string;
  pageUrl?: string;
  gbpUrl?: string;
  instagramHandle?: string;
  rating?: number;
  reviewCount?: number;
  score: number;
  napMatch: "pass" | "warn" | "fail" | "unknown";
  hasLocalSchema: boolean;
  hasLocalCta: boolean;
  cityInTitle: boolean;
  topIssue: string;
  quickFix: string;
  reviewThemes?: { praise: string[]; complaints: string[] };
}

export interface BranchReport {
  kind: "branch";
  host: string;
  brandName: string;
  checkedAt: string;
  score: number;
  summary: string;
  sections: Section[];
  topFixes: Fix[];
  branches: BranchAuditItem[];
  consistencyNotes: string[];
  localPlaybook: { title: string; impact: Impact; action: string }[];
  contactedAt?: string;
}

export type AnyReport = SeoReport | BrandReport | SocialReport | BranchReport;

export const IMPACT_ORDER: Record<Impact, number> = { high: 0, medium: 1, low: 2 };
export const STATUS_ORDER: Record<CheckStatus, number> = { fail: 0, warn: 1, info: 2, pass: 3 };

/** Section score from its checks: a pass is worth everything, a warning half, a fail nothing. Info does not count. */
export function scoreChecks(checks: Check[]) {
  const weight = { high: 3, medium: 2, low: 1 } as const;
  let total = 0;
  let got = 0;
  for (const c of checks) {
    if (c.status === "info") continue;
    total += weight[c.impact];
    got += weight[c.impact] * (c.status === "pass" ? 1 : c.status === "warn" ? 0.5 : 0);
  }
  return total ? Math.round((got / total) * 100) : 100;
}

export const scoreWord = (n: number) => (n >= 85 ? "Strong" : n >= 70 ? "Good" : n >= 50 ? "Needs work" : "Weak");
