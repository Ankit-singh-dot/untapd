import "server-only";
import { z } from "zod";
import { askJson, tidy } from "@/lib/ai";
import { readPage, safeTextSnippet } from "@/lib/audit/branch-helpers";
import { summarise } from "@/lib/audit/summary";
import { scoreChecks, type BranchAuditItem, type BranchReport, type Check, type Section } from "@/lib/audit/types";
import { readSeoPage } from "@/lib/audit/crawl";

export interface BranchInput {
  id?: string;
  name: string;
  city: string;
  address?: string | null;
  phone?: string | null;
  pageUrl?: string | null;
  gbpUrl?: string | null;
  instagramHandle?: string | null;
  rating?: number | null;
  reviewCount?: number | null;
  reviewNotes?: string | null;
}

const digitsOnly = (s?: string | null) => (s ?? "").replace(/\D/g, "");
const LOCAL_SCHEMA = /localbusiness|store|restaurant|beautysalon|hairsalon|clinic|dentist|physician|healthandbeautybusiness|auto|realestate|hotel|hospital|cafe/i;

const reviewAnalysisSchema = z.object({
  branches: z.array(z.object({
    name: z.string(),
    praise: z.array(z.string()).catch([]),
    complaints: z.array(z.string()).catch([]),
  })).catch([]),
  consistencyNotes: z.array(z.string()).catch([]),
  localPlaybook: z.array(z.object({
    title: z.string(),
    impact: z.enum(["high", "medium", "low"]).catch("medium"),
    action: z.string(),
  })).catch([]),
});

export async function runBranchAudit(input: {
  brandName: string;
  host: string;
  websiteUrl?: string | null;
  branches: BranchInput[];
}): Promise<BranchReport> {
  if (!input.branches.length) {
    throw new Error("Add at least one branch or location first so there is a real outlet to audit.");
  }

  const items: BranchAuditItem[] = [];
  for (const b of input.branches.slice(0, 20)) {
    const targetUrl = b.pageUrl || input.websiteUrl || null;
    let napMatch: BranchAuditItem["napMatch"] = "unknown";
    let hasLocalSchema = false;
    let hasLocalCta = false;
    let cityInTitle = false;
    let pageSnippet = "";

    if (targetUrl) {
      try {
        const [seo, parsed] = await Promise.all([
          readSeoPage(targetUrl).catch(() => null),
          readPage(targetUrl).catch(() => null),
        ]);
        const fullText = `${seo?.title ?? ""} ${seo?.h1.join(" ") ?? ""} ${seo?.text ?? ""} ${parsed?.page.text ?? ""}`.toLowerCase();
        pageSnippet = safeTextSnippet(seo?.text ?? parsed?.page.text ?? "", 400);

        const cityHit = b.city ? fullText.includes(b.city.toLowerCase()) : false;
        const phoneDigits = digitsOnly(b.phone);
        const pageDigits = digitsOnly(fullText);
        const phoneHit = phoneDigits.length >= 6 ? pageDigits.includes(phoneDigits.slice(-8)) : true;
        const addrTokens = (b.address ?? "").toLowerCase().split(/[\s,]+/).filter((t) => t.length >= 4).slice(0, 3);
        const addrHit = addrTokens.length ? addrTokens.some((t) => fullText.includes(t)) : true;

        napMatch = cityHit && phoneHit && addrHit ? "pass" : cityHit || phoneHit ? "warn" : "fail";
        hasLocalSchema = (seo?.schemaTypes ?? []).some((t) => LOCAL_SCHEMA.test(t));
        hasLocalCta = ((seo?.forms ?? 0) > 0) || ((seo?.contacts ?? 0) > 0) || ((parsed?.page.forms ?? 0) > 0) || ((parsed?.page.contactLinks ?? 0) > 0);
        const headingText = `${seo?.title ?? ""} ${(seo?.h1 ?? []).join(" ")}`.toLowerCase();
        cityInTitle = !!b.city && headingText.includes(b.city.toLowerCase());
      } catch {
        napMatch = "fail";
      }
    }

    let score = 100;
    if (!b.pageUrl) score -= 18;
    if (!b.gbpUrl) score -= 15;
    if (!b.phone || !b.address) score -= 12;
    if (napMatch === "fail") score -= 22;
    else if (napMatch === "warn") score -= 10;
    if (!hasLocalSchema) score -= 10;
    if (!hasLocalCta) score -= 12;
    if (!cityInTitle) score -= 8;
    if (b.rating !== null && b.rating !== undefined) {
      if (b.rating < 3.8) score -= 18;
      else if (b.rating < 4.3) score -= 8;
    } else {
      score -= 6;
    }
    if ((b.reviewCount ?? 0) < 25) score -= 8;
    score = Math.max(15, Math.min(100, score));

    const issues: [boolean, string, string][] = [
      [!b.pageUrl, "No dedicated branch landing page", `Create a dedicated page like /locations/${b.city.toLowerCase().replace(/[^a-z0-9]+/g, "-")} with local proof, hours, and map.`],
      [!b.gbpUrl, "Missing Google Business Profile link", "Link and verify the branch's Google Business Profile with categories, photos, and weekly posts."],
      [napMatch === "fail", "Branch address/phone not visible on page", "Show exact Name, Address, Phone, and opening hours in crawlable text on the branch page."],
      [!hasLocalSchema, "Missing LocalBusiness structured data", "Add JSON-LD LocalBusiness schema with geo coordinates, phone, and openingHoursSpecification."],
      [!hasLocalCta, "No direct call, WhatsApp, or booking CTA", "Add a prominent click-to-call, WhatsApp, or appointment button above the fold."],
      [!cityInTitle, "City name missing from title/H1", `Include "${b.city}" and your primary service in the branch page title and H1.`],
      [b.rating !== null && b.rating !== undefined && b.rating < 4.3, `Rating (${b.rating}) trails top local pack benchmarks`, "Trigger a post-visit WhatsApp/SMS review link for happy customers and reply to every review."],
      [(b.reviewCount ?? 0) < 25, `Low review volume (${b.reviewCount ?? 0} reviews)`, "Run a 14-day review push with a tracked QR code at checkout or reception."],
    ];
    const firstIssue = issues.find(([cond]) => cond);
    items.push({
      id: b.id,
      name: b.name,
      city: b.city,
      address: b.address ?? undefined,
      phone: b.phone ?? undefined,
      pageUrl: b.pageUrl ?? undefined,
      gbpUrl: b.gbpUrl ?? undefined,
      instagramHandle: b.instagramHandle ?? undefined,
      rating: b.rating ?? undefined,
      reviewCount: b.reviewCount ?? undefined,
      score,
      napMatch,
      hasLocalSchema,
      hasLocalCta,
      cityInTitle,
      topIssue: firstIssue?.[1] ?? (pageSnippet ? "Strong local setup; keep review velocity active" : "Add branch page & GBP URL for deeper checks"),
      quickFix: firstIssue?.[2] ?? "Post weekly branch updates and customer photos to Google Business Profile.",
    });
  }

  const aiRead = await askJson(
    reviewAnalysisSchema,
    `You are a multi-location & local growth strategist auditing branches for ${input.brandName}.
Branches:
${items.map((b, i) => {
  const src = input.branches[i];
  return `- ${b.name} (${b.city}): score=${b.score}/100, rating=${b.rating ?? "unknown"}, reviews=${b.reviewCount ?? "unknown"}, page=${b.pageUrl ?? "missing"}, gbp=${b.gbpUrl ? "yes" : "missing"}, issue=${b.topIssue}${src?.reviewNotes ? `\n  Customer review notes: ${src.reviewNotes.slice(0, 500)}` : ""}`;
}).join("\n")}

Return JSON:
{
  "branches": [{"name": "exact branch name", "praise": ["up to 2 strengths from notes"], "complaints": ["up to 2 friction points from notes"]}],
  "consistencyNotes": ["3 crisp observations comparing branches: gaps in ratings, pages, or local consistency"],
  "localPlaybook": [{"title": "concrete local action", "impact": "high|medium|low", "action": "how to run it across branches in 1 sentence"}]
}
Use only the facts provided; never invent numbers.`,
    { job: "think", maxTokens: 1400, temperature: 0.3 },
  ).catch(() => ({ branches: [], consistencyNotes: [], localPlaybook: [] }));

  for (const item of items) {
    const found = aiRead.branches.find((x) => x.name.toLowerCase() === item.name.toLowerCase());
    if (found && (found.praise.length || found.complaints.length)) {
      item.reviewThemes = { praise: found.praise.map(tidy), complaints: found.complaints.map(tidy) };
    }
  }

  const total = items.length;
  const withPage = items.filter((b) => !!b.pageUrl).length;
  const withGbp = items.filter((b) => !!b.gbpUrl).length;
  const napGood = items.filter((b) => b.napMatch === "pass").length;
  const schemaGood = items.filter((b) => b.hasLocalSchema).length;
  const ctaGood = items.filter((b) => b.hasLocalCta).length;
  const cityGood = items.filter((b) => b.cityInTitle).length;
  const rated = items.filter((b) => typeof b.rating === "number");
  const avgRating = rated.length ? Math.round((rated.reduce((s, b) => s + (b.rating ?? 0), 0) / rated.length) * 10) / 10 : undefined;
  const lowReview = items.filter((b) => (b.reviewCount ?? 0) < 25).length;

  const sections: Section[] = [];
  const sec = (id: string, title: string, about: string, checks: Check[]) => sections.push({ id, title, about, score: scoreChecks(checks), checks });

  sec("local-pages", "Local Landing Pages", "Whether each branch has a dedicated, high-converting local page.", [
    {
      id: "dedicated-pages",
      title: "Dedicated page per branch",
      status: withPage === total ? "pass" : withPage > 0 ? "warn" : "fail",
      impact: "high",
      value: `${withPage}/${total}`,
      detail: `${withPage} of ${total} branches have their own local web page.`,
      fix: withPage < total ? "Create one landing page per branch with local photos, staff/hours, directions, and reviews." : undefined,
    },
    {
      id: "city-titles",
      title: "City targeted in title & H1",
      status: cityGood === total ? "pass" : cityGood > 0 ? "warn" : "fail",
      impact: "high",
      value: `${cityGood}/${total}`,
      detail: `${cityGood} of ${total} branch pages include the city name in their title or H1.`,
      fix: cityGood < total ? "Lead each branch page title with '[Service] in [City] | [Brand]'." : undefined,
    },
    {
      id: "local-cta",
      title: "Direct local booking or WhatsApp CTA",
      status: ctaGood === total ? "pass" : ctaGood > 0 ? "warn" : "fail",
      impact: "high",
      value: `${ctaGood}/${total}`,
      detail: `${ctaGood} of ${total} branch pages make it obvious how to call, WhatsApp, or book.`,
      fix: ctaGood < total ? "Add a sticky Call / WhatsApp / Book Visit button tailored to that branch's phone number." : undefined,
    },
  ]);

  sec("nap-schema", "NAP & Local Schema", "Name, Address, Phone consistency and LocalBusiness structured data.", [
    {
      id: "nap-match",
      title: "Name, address & phone match on site",
      status: napGood === total ? "pass" : napGood > 0 ? "warn" : "fail",
      impact: "high",
      value: `${napGood}/${total}`,
      detail: `${napGood} of ${total} branches show matching city, address, and phone on their page.`,
      fix: napGood < total ? "Keep identical Name, Address, and Phone formatting across website, Google Business Profile, and directories." : undefined,
    },
    {
      id: "local-schema",
      title: "LocalBusiness JSON-LD schema",
      status: schemaGood === total ? "pass" : schemaGood > 0 ? "warn" : "fail",
      impact: "medium",
      value: `${schemaGood}/${total}`,
      detail: `${schemaGood} of ${total} branch pages declare LocalBusiness structured data for Google Maps & AI answers.`,
      fix: schemaGood < total ? "Embed LocalBusiness JSON-LD on each branch page with address, phone, geo, and openingHours." : undefined,
    },
    {
      id: "gbp-linked",
      title: "Google Business Profile mapped",
      status: withGbp === total ? "pass" : withGbp > 0 ? "warn" : "fail",
      impact: "high",
      value: `${withGbp}/${total}`,
      detail: `${withGbp} of ${total} branches have a mapped Google Business Profile link.`,
      fix: withGbp < total ? "Claim and verify every branch on Google Business Profile and link its map URL here." : undefined,
    },
  ]);

  sec("reputation", "Ratings & Reviews", "Local pack trust signals across branches.", [
    {
      id: "avg-rating",
      title: "Average branch rating",
      status: avgRating === undefined ? "info" : avgRating >= 4.4 ? "pass" : avgRating >= 4.0 ? "warn" : "fail",
      impact: "high",
      value: avgRating !== undefined ? `${avgRating} ★` : "Not recorded",
      detail: avgRating !== undefined ? `Average rating across ${rated.length} rated branches is ${avgRating} stars.` : "Add Google ratings per branch to track reputation gaps.",
      fix: avgRating !== undefined && avgRating < 4.4 ? "Automate post-visit review asks for 5-star experiences and resolve sub-4-star feedback privately first." : undefined,
    },
    {
      id: "review-volume",
      title: "Review depth (25+ per branch)",
      status: lowReview === 0 ? "pass" : lowReview < total ? "warn" : "fail",
      impact: "medium",
      value: `${total - lowReview}/${total}`,
      detail: `${total - lowReview} of ${total} branches have at least 25 reviews.`,
      fix: lowReview > 0 ? "Place QR review cards at checkout and run a 14-day WhatsApp review ask to recent customers." : undefined,
    },
  ]);

  const score = Math.round(items.reduce((s, b) => s + b.score, 0) / items.length);
  const { summary, fixes } = await summarise(`${input.brandName} (${items.length} branches)`, score, sections, "a multi-location local growth strategist");

  return {
    kind: "branch",
    host: input.host,
    brandName: input.brandName,
    checkedAt: new Date().toISOString(),
    score,
    summary,
    sections,
    topFixes: fixes,
    branches: items.sort((a, b) => a.score - b.score),
    consistencyNotes: aiRead.consistencyNotes.map(tidy),
    localPlaybook: aiRead.localPlaybook.map((p) => ({ ...p, title: tidy(p.title), action: tidy(p.action) })),
  };
}
