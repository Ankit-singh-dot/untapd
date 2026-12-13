import "server-only";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { askJson } from "@/lib/ai";
import { pick, summarise } from "./summary";
import { fetchText, linkStatus, pool, readSeoPage, type SeoPage, brandName } from "./crawl";
import { scoreChecks, type Check, type KeywordIdea, type Section, type SeoReport, type SpeedResult } from "./types";

// ---- Small helpers ----

const n = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
const label = (path: string) => (path === "/" ? "Home" : path);
const secs = (ms?: number) => (ms === undefined ? "?" : `${(ms / 1000).toFixed(1)} s`);

function check(c: Omit<Check, "pages"> & { pages?: string[] }): Check {
  return { ...c, pages: c.pages?.length ? [...new Set(c.pages)].map(label) : undefined };
}

/** pass when nothing is wrong, warn when a few pages are, fail when many are or it matters a lot. */
function share(bad: SeoPage[], all: SeoPage[], failAt = 0.5): Check["status"] {
  if (!bad.length) return "pass";
  return bad.length / all.length >= failAt ? "fail" : "warn";
}

// ---- robots.txt ----

/** Crawlers that feed AI assistants and answer engines, and who runs them. */
const AI_BOTS = [
  ["GPTBot", "OpenAI (ChatGPT training)"],
  ["OAI-SearchBot", "OpenAI (ChatGPT search)"],
  ["ChatGPT-User", "OpenAI (ChatGPT browsing)"],
  ["ClaudeBot", "Anthropic (Claude)"],
  ["Claude-SearchBot", "Anthropic (Claude search)"],
  ["PerplexityBot", "Perplexity"],
  ["Google-Extended", "Google (Gemini)"],
  ["Applebot-Extended", "Apple Intelligence"],
  ["CCBot", "Common Crawl (used by many AI models)"],
] as const;

function parseRobots(text: string) {
  const groups: { agents: string[]; allow: string[]; disallow: string[] }[] = [];
  const sitemaps: string[] = [];
  let current: (typeof groups)[number] | null = null;
  let lastWasAgent = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, "").trim();
    const m = /^([a-z-]+)\s*:\s*(.*)$/i.exec(line);
    if (!m) continue;
    const [, key, value] = m;
    const k = key.toLowerCase();
    if (k === "sitemap") sitemaps.push(value.trim());
    else if (k === "user-agent") {
      if (!current || !lastWasAgent) groups.push((current = { agents: [], allow: [], disallow: [] }));
      current.agents.push(value.trim().toLowerCase());
      lastWasAgent = true;
      continue;
    } else if (current && k === "disallow") current.disallow.push(value.trim());
    else if (current && k === "allow") current.allow.push(value.trim());
    lastWasAgent = false;
  }
  const groupFor = (bot: string) => groups.find((g) => g.agents.includes(bot.toLowerCase())) ?? groups.find((g) => g.agents.includes("*"));
  /** Whether the bot may read the home page. */
  const allowed = (bot: string) => {
    const g = groupFor(bot);
    if (!g) return true;
    const blocksAll = g.disallow.some((d) => d === "/" || d === "/*");
    return !blocksAll || g.allow.some((a) => a === "/" || a === "/$");
  };
  return { groups, sitemaps, allowed };
}

// ---- Sitemap ----

const locs = (xml: string) => [...xml.matchAll(/<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]\s]+)\s*(?:\]\]>)?\s*<\/loc>/gi)].map((m) => m[1].replace(/&amp;/g, "&"));
const lastmods = (xml: string) => [...xml.matchAll(/<lastmod>\s*([^<\s]+)\s*<\/lastmod>/gi)].map((m) => m[1]);

async function readSitemaps(origin: string, declared: string[]) {
  const candidates = [...new Set([...declared, `${origin}/sitemap.xml`, `${origin}/sitemap_index.xml`])].slice(0, 4);
  const urls = new Set<string>();
  const dates: string[] = [];
  let found = "";
  for (const address of candidates) {
    const r = await fetchText(address, 5_000_000);
    if (!/<(urlset|sitemapindex)/i.test(r.text)) continue;
    found ||= address;
    if (/<sitemapindex/i.test(r.text)) {
      for (const child of locs(r.text).slice(0, 4)) {
        const c = await fetchText(child, 5_000_000);
        locs(c.text).forEach((l) => urls.add(l));
        dates.push(...lastmods(c.text));
      }
    } else {
      locs(r.text).forEach((l) => urls.add(l));
      dates.push(...lastmods(r.text));
    }
    if (urls.size) break;
  }
  const newest = dates.map((d) => new Date(d)).filter((d) => !isNaN(d.getTime())).sort((a, b) => b.getTime() - a.getTime())[0];
  return { found, urls: [...urls], newest };
}

// ---- Free outside sources ----

/** Google PageSpeed, phone test. A key is optional; without one Google allows a handful of runs a day. */
async function pageSpeed(url: string): Promise<SpeedResult | null> {
  const api = new URL("https://www.googleapis.com/pagespeedonline/v5/runPagespeed");
  api.searchParams.set("url", url);
  api.searchParams.set("strategy", "mobile");
  for (const c of ["performance", "seo", "accessibility", "best-practices"]) api.searchParams.append("category", c);
  if (process.env.PAGESPEED_API_KEY) api.searchParams.set("key", process.env.PAGESPEED_API_KEY);
  try {
    const res = await fetch(api, { signal: AbortSignal.timeout(150_000) });
    if (!res.ok) return null;
    type Audit = { numericValue?: number };
    type Metric = { percentile?: number; category?: string };
    const j = (await res.json()) as {
      lighthouseResult?: { categories?: Record<string, { score?: number }>; audits?: Record<string, Audit> };
      loadingExperience?: { overall_category?: string; metrics?: Record<string, Metric> };
    };
    const cat = (k: string) => (j.lighthouseResult?.categories?.[k]?.score ?? undefined) === undefined ? undefined : Math.round((j.lighthouseResult!.categories![k].score ?? 0) * 100);
    const a = (k: string) => j.lighthouseResult?.audits?.[k]?.numericValue;
    const f = j.loadingExperience?.metrics;
    return {
      performance: cat("performance"),
      seo: cat("seo"),
      accessibility: cat("accessibility"),
      bestPractices: cat("best-practices"),
      lcp: a("largest-contentful-paint"),
      cls: a("cumulative-layout-shift"),
      tbt: a("total-blocking-time"),
      fcp: a("first-contentful-paint"),
      field: f
        ? {
            lcp: f.LARGEST_CONTENTFUL_PAINT_MS?.percentile,
            inp: f.INTERACTION_TO_NEXT_PAINT?.percentile,
            cls: f.CUMULATIVE_LAYOUT_SHIFT_SCORE?.percentile !== undefined ? f.CUMULATIVE_LAYOUT_SHIFT_SCORE.percentile / 100 : undefined,
            verdict: j.loadingExperience?.overall_category,
          }
        : undefined,
    };
  } catch {
    return null;
  }
}

let rdapServers: [string[], string[]][] | null = null;

/** When the domain was registered, from the registry's own RDAP server (found through IANA's list), with rdap.org as a fallback. */
async function domainAge(host: string) {
  const domain = host.replace(/^www\./, "").toLowerCase();
  const tld = domain.split(".").pop() ?? "";
  const read = async (url: string) => {
    const res = await fetch(url, { signal: AbortSignal.timeout(8000), headers: { accept: "application/rdap+json", "user-agent": "Mozilla/5.0 (compatible; SiteAudit/1.0)" } });
    if (!res.ok) return undefined;
    const j = (await res.json()) as { events?: { eventAction: string; eventDate: string }[] };
    const at = j.events?.find((e) => e.eventAction === "registration")?.eventDate;
    return at ? new Date(at) : undefined;
  };
  try {
    rdapServers ??= ((await (await fetch("https://data.iana.org/rdap/dns.json", { signal: AbortSignal.timeout(8000) })).json()) as { services: [string[], string[]][] }).services;
    const server = rdapServers.find(([tlds]) => tlds.includes(tld))?.[1][0];
    if (server) {
      const found = await read(`${server.replace(/\/$/, "")}/domain/${domain}`).catch(() => undefined);
      if (found) return found;
    }
  } catch {}
  return read(`https://rdap.org/domain/${domain}`).catch(() => undefined);
}

/** Open PageRank, a free 0 to 10 authority score built from Common Crawl links. Needs a free key. */
async function openPageRank(host: string) {
  const key = process.env.OPENPAGERANK_API_KEY;
  if (!key) return undefined;
  try {
    const res = await fetch(`https://openpagerank.com/api/v1.0/getPageRank?domains%5B0%5D=${encodeURIComponent(host.replace(/^www\./, ""))}`, { headers: { "API-OPR": key }, signal: AbortSignal.timeout(8000) });
    const j = (await res.json()) as { response?: { page_rank_decimal?: number | string }[] };
    const v = Number(j.response?.[0]?.page_rank_decimal);
    return Number.isFinite(v) ? v : undefined;
  } catch {
    return undefined;
  }
}

/** Whether the business is a known entity in Wikidata, which search engines and AI models lean on. */
async function wikidata(name: string, host: string) {
  if (!name) return undefined;
  try {
    const api = `https://www.wikidata.org/w/api.php?action=wbsearchentities&format=json&language=en&limit=5&search=${encodeURIComponent(name)}`;
    const res = await fetch(api, { headers: { "user-agent": "SiteAuditBot/1.0" }, signal: AbortSignal.timeout(8000) });
    const j = (await res.json()) as { search?: { id: string; label?: string; description?: string; url?: string }[] };
    const bare = host.replace(/^www\./, "").split(".")[0];
    const hit = j.search?.find((s) => (s.label ?? "").toLowerCase().replace(/\s+/g, "").includes(bare) || bare.includes((s.label ?? "").toLowerCase().replace(/\s+/g, "")));
    return hit ? `${hit.label}${hit.description ? `, ${hit.description}` : ""} (${hit.id})` : undefined;
  } catch {
    return undefined;
  }
}

// ---- Keywords ----

const STOP = new Set(
  "a about above after again all also am an and any are as at be because been before being below between both but by can could did do does doing down during each few for from further get had has have having he her here hers him his how i if in into is it its just me more most my no nor not now of off on once only or other our ours out over own same she should so some such than that the their them then there these they this those through to too under until up very was we were what when where which while who whom why will with would you your yours us one two new get make made like best many much way well even back use used using also via per etc lets its youre were weve theyre dont cant read more learn click home page contact menu privacy terms cookies cookie policy rights reserved copyright"
    .split(" "),
);

function phrases(text: string) {
  const words = text.toLowerCase().replace(/['’]/g, "").replace(/[^\p{L}\p{N}\s-]/gu, " ").split(/\s+/).filter((w) => w.length > 1 && !/^\d+$/.test(w));
  const counts = new Map<string, number>();
  for (let size = 1; size <= 3; size++) {
    for (let i = 0; i + size <= words.length; i++) {
      const gram = words.slice(i, i + size);
      if (STOP.has(gram[0]) || STOP.has(gram[gram.length - 1]) || gram.some((w) => w.length < 3 && size === 1)) continue;
      const key = gram.join(" ");
      counts.set(key, (counts.get(key) ?? 0) + (size === 1 ? 1 : 1.6 * size));
    }
  }
  return [...counts].filter(([k, v]) => v >= 3 && k.length > 3).sort((a, b) => b[1] - a[1]);
}

const keywordSchema = z.object({
  ideas: z.array(z.record(z.string(), z.unknown())).transform((list) =>
    list.map((o) => ({
      keyword: pick(o, "keyword", "phrase", "search", "query", "term") ?? "",
      intent: (["find", "compare", "buy", "local"].includes(String(o.intent)) ? o.intent : "find") as KeywordIdea["intent"],
      covered: o.covered === true || o.covered === "true",
      where: pick(o, "where", "page", "path", "url") ?? "new page",
      suggestion: pick(o, "suggestion", "change", "action", "fix") ?? "",
    })).filter((i) => i.keyword).slice(0, 12),
  ),
});

async function keywordIdeas(pages: SeoPage[], top: string[]): Promise<KeywordIdea[]> {
  const material = pages.slice(0, 5).map((p) => `PAGE ${p.path}\nTITLE: ${p.title}\nH1: ${p.h1.join(" | ")}\nTEXT: ${p.text.slice(0, 700)}`).join("\n\n");
  try {
    const out = await askJson(keywordSchema,
      `You are an SEO strategist. From this website, list 10 search phrases real customers would type to find a business like this, the way people actually search (include the city or country only if the site names one).
For each: intent (find = learning, compare = weighing options, buy = ready to act, local = near me), covered (true only if a page clearly targets it in its title or main heading), where (the path that should rank, or "new page"), and suggestion (one concrete change, under 22 words, like a new title or section).
Phrases the site uses most: ${top.slice(0, 25).join(", ")}.
No search volumes; do not invent numbers. Answer in JSON exactly like:
{"ideas": [{"keyword": "brand strategy agency mumbai", "intent": "buy", "covered": false, "where": "/services", "suggestion": "Title: Brand Strategy Agency in Mumbai | Name"}]}

${material}`, { job: "think", maxTokens: 2200, temperature: 0.3 });
    return out.ideas;
  } catch {
    return [];
  }
}

// ---- The audit ----

export async function runSeoAudit(address: string, businessName = ""): Promise<SeoReport> {
  const start = new URL(address);
  let home: SeoPage;
  try {
    home = await readSeoPage(address);
  } catch {
    throw new Error(`We could not open ${start.hostname}. It may be down or blocking automatic visits.`);
  }
  if (home.status >= 400) throw new Error(`${start.hostname} answered with error ${home.status}.`);
  const finalOrigin = new URL(home.url).origin;
  const host = new URL(home.url).host;

  // Outside sources start now and run while the site is read.
  const speedJob = pageSpeed(home.url);
  const ageJob = domainAge(host);
  const rankJob = openPageRank(host);

  const robotsRes = await fetchText(`${finalOrigin}/robots.txt`);
  const robotsFound = robotsRes.status === 200 && /user-agent|sitemap|disallow/i.test(robotsRes.text);
  const robots = parseRobots(robotsFound ? robotsRes.text : "");
  const [sitemap, llms, notFound, plain] = await Promise.all([
    readSitemaps(finalOrigin, robots.sitemaps),
    fetchText(`${finalOrigin}/llms.txt`, 500_000),
    linkStatus(`${finalOrigin}/this-page-should-not-exist-${randomBytes(4).toString("hex")}`),
    fetchText(`http://${host}/`, 5_000_000),
  ]);

  // Pages: what the home page links to, topped up from the sitemap.
  const same = (u: string) => { try { return new URL(u).host.replace(/^www\./, "") === host.replace(/^www\./, ""); } catch { return false; } };
  const queue = [...new Set([...home.internal, ...sitemap.urls.filter(same)])]
    .filter((u) => new URL(u).pathname !== home.path && !/login|signin|sign-in|cart|checkout|account|wp-admin|privacy|terms|cookie|legal|disclaimer|\/tag\/|\/author\//i.test(u))
    .sort((a, b) => new URL(a).pathname.split("/").length - new URL(b).pathname.split("/").length)
    .slice(0, 11);
  const others = (await pool(queue, 4, (u) => readSeoPage(u).catch(() => null))).filter((p): p is SeoPage => !!p && p.status < 400 && (p.words > 0 || !!p.title));
  const seen = new Set<string>([home.path]);
  const pages = [home, ...others.filter((p) => (seen.has(p.path) ? false : (seen.add(p.path), true)))];

  // Links: a sample of internal ones not already read, and outside ones.
  const allInternal = [...new Set(pages.flatMap((p) => p.internal))].filter((u) => !pages.some((p) => p.url === u || p.asked === u));
  const allExternal = [...new Set(pages.flatMap((p) => p.external))].filter((u) => !/(facebook|instagram|linkedin|twitter|x)\.com/.test(u));
  const [internalStatus, externalStatus, sitemapStatus] = await Promise.all([
    pool(allInternal.slice(0, 30), 6, async (u) => ({ u, s: await linkStatus(u) })),
    pool(allExternal.slice(0, 15), 5, async (u) => ({ u, s: await linkStatus(u) })),
    pool(sitemap.urls.slice(0, 15), 5, async (u) => ({ u, s: await linkStatus(u) })),
  ]);
  const brokenInternal = internalStatus.filter((l) => l.s >= 400 || l.s === 0);
  const brokenExternal = externalStatus.filter((l) => l.s >= 400 && l.s !== 403 && l.s !== 429);
  const brokenSitemap = sitemapStatus.filter((l) => l.s >= 400 || l.s === 0);

  const text = pages.map((p) => `${p.title} ${p.h1.join(" ")} ${p.text}`).join(" ");
  const ranked = phrases(text);
  const top = ranked.slice(0, 40).map(([k]) => k);
  const name = businessName || brandName(home.title, host);
  const [speed, age, rank, wiki, ideas] = await Promise.all([speedJob, ageJob, rankJob, wikidata(name, host), keywordIdeas(pages, top)]);

  const sections: Section[] = [];
  const sec = (id: string, title: string, about: string, checks: Check[]) => sections.push({ id, title, about, score: scoreChecks(checks), checks });

  // 1. On-page
  {
    const thin = pages.filter((p) => p.words < 250);
    const h1Bad = pages.filter((p) => p.h1.length !== 1);
    const noH2 = pages.filter((p) => p.h2 === 0 && p.words > 300);
    const alt = pages.filter((p) => p.images > 0 && p.imagesNoAlt / p.images > 0.2);
    const fewLinks = pages.filter((p) => p.internal.length < 3);
    const badSlug = pages.filter((p) => p.path.length > 75 || /[A-Z_]|\.php|\?|%20/.test(p.path));
    const focus = pages.map((p) => {
      const words = (p.title + " " + p.h1.join(" ")).toLowerCase();
      return { p, hit: top.find((k) => k.includes(" ") && words.includes(k)) ?? top.find((k) => words.includes(k)) };
    });
    const noFocus = focus.filter((f) => !f.hit).map((f) => f.p);
    sec("onpage", "On-page", "What each page says, and whether search engines can tell what it is about.", [
      check({ id: "words", title: "Enough to read on each page", status: share(thin, pages), impact: "high", value: `${n(thin.length, "thin page")}`, detail: thin.length ? `${n(thin.length, "page")} ${thin.length === 1 ? "carries" : "carry"} under 250 words in the HTML. Search engines and AI assistants rank pages that answer the question fully.` : "Every page carries enough text.", fix: thin.length ? "Add useful detail: who it is for, what is included, prices or ranges, questions customers ask, and proof." : undefined, pages: thin.map((p) => p.path) }),
      check({ id: "h1", title: "One main heading per page", status: share(h1Bad, pages, 0.3), impact: "medium", detail: h1Bad.length ? `${n(h1Bad.length, "page")} ${h1Bad.length === 1 ? "has" : "have"} ${h1Bad.some((p) => !p.h1.length) ? "no H1, or more than one" : "more than one H1"}.` : "Each page has exactly one H1.", fix: h1Bad.length ? "Give each page one H1 that says what the page offers, and turn the rest into H2s." : undefined, pages: h1Bad.map((p) => p.path) }),
      check({ id: "h2", title: "Sections with subheadings", status: share(noH2, pages), impact: "low", detail: noH2.length ? `${n(noH2.length, "long page")} have no H2 subheadings.` : "Longer pages are broken into sections.", fix: noH2.length ? "Break long pages into sections with H2s that read like the questions people ask." : undefined, pages: noH2.map((p) => p.path) }),
      check({ id: "focus", title: "Each page targets a clear topic", status: share(noFocus, pages), impact: "high", detail: noFocus.length ? `${n(noFocus.length, "page")} ${noFocus.length === 1 ? "uses" : "use"} none of the site's main phrases in the title or H1, so it is unclear what they should rank for.` : "Titles and headings use the phrases the site is about.", fix: noFocus.length ? "Pick one phrase per page from the Keywords section and put it in the title, the H1 and the first paragraph." : undefined, pages: noFocus.map((p) => p.path) }),
      check({ id: "alt", title: "Pictures described with alt text", status: share(alt, pages), impact: "medium", value: `${pages.reduce((s, p) => s + p.imagesNoAlt, 0)} without`, detail: alt.length ? `${n(alt.length, "page")} ${alt.length === 1 ? "has" : "have"} pictures with no alt text. Image search and screen readers skip them.` : "Pictures are described.", fix: alt.length ? "Describe each meaningful picture in a few words; use alt=\"\" only for decoration." : undefined, pages: alt.map((p) => p.path) }),
      check({ id: "internal", title: "Pages link to each other", status: share(fewLinks, pages), impact: "medium", detail: fewLinks.length ? `${n(fewLinks.length, "page")} ${fewLinks.length === 1 ? "links" : "link"} to fewer than 3 other pages on the site.` : "Pages are well linked together.", fix: fewLinks.length ? "Link related pages with words that describe them, like “wedding photography packages” rather than “click here”." : undefined, pages: fewLinks.map((p) => p.path) }),
      check({ id: "slugs", title: "Clean web addresses", status: share(badSlug, pages), impact: "low", detail: badSlug.length ? `${n(badSlug.length, "address", "addresses")} are long, use capitals or underscores, or carry parameters.` : "Addresses are short and readable.", fix: badSlug.length ? "Use short lowercase addresses with hyphens, like /services/brand-strategy, and redirect the old ones." : undefined, pages: badSlug.map((p) => p.path) }),
    ]);
  }

  // 2. Meta data
  {
    const titles = pages.map((p) => p.title);
    const descs = pages.map((p) => p.description);
    const badTitle = pages.filter((p) => p.title.length < 25 || p.title.length > 62);
    const dupTitle = pages.filter((p) => p.title && titles.filter((t) => t === p.title).length > 1);
    const badDesc = pages.filter((p) => p.description.length < 70 || p.description.length > 165);
    const dupDesc = pages.filter((p) => p.description && descs.filter((t) => t === p.description).length > 1);
    const noCanon = pages.filter((p) => !p.canonical);
    const wrongCanon = pages.filter((p) => { try { return p.canonical && new URL(p.canonical, p.url).host.replace(/^www\./, "") !== host.replace(/^www\./, ""); } catch { return true; } });
    const noOg = pages.filter((p) => !p.og.image || !p.og.title);
    const noIndex = pages.filter((p) => /noindex/.test(p.robotsMeta));
    sec("meta", "Meta data", "The title, description and tags that decide how the site looks in Google and when shared.", [
      check({ id: "title", title: "Titles that fit in Google", status: share(badTitle, pages, 0.4), impact: "high", detail: badTitle.length ? `${n(badTitle.length, "title")} ${badTitle.length === 1 ? "is" : "are"} under 25 or over 62 characters, so Google rewrites or cuts them.` : "Titles are a good length.", fix: badTitle.length ? "Write 40 to 60 characters: the main phrase first, then the brand. Example: “Brand Strategy for Startups | Untapd”." : undefined, pages: badTitle.map((p) => p.path) }),
      check({ id: "dup-title", title: "Every title is different", status: dupTitle.length ? "fail" : "pass", impact: "medium", detail: dupTitle.length ? `${n(dupTitle.length, "page")} share a title with another page.` : "Every page has its own title.", fix: dupTitle.length ? "Write a title about each page; Google treats identical titles as near-duplicate pages." : undefined, pages: dupTitle.map((p) => p.path) }),
      check({ id: "desc", title: "Descriptions that earn the click", status: share(badDesc, pages, 0.4), impact: "high", detail: badDesc.length ? `${n(badDesc.length, "page")} ${badDesc.length === 1 ? "has" : "have"} no description, or one that is too short or too long.` : "Descriptions are a good length.", fix: badDesc.length ? "Write 120 to 155 characters: who it is for, what they get, and what to do next." : undefined, pages: badDesc.map((p) => p.path) }),
      check({ id: "dup-desc", title: "Every description is different", status: dupDesc.length ? "warn" : "pass", impact: "low", detail: dupDesc.length ? `${n(dupDesc.length, "page")} repeat another page's description.` : "Descriptions are unique.", fix: dupDesc.length ? "Give each page its own description." : undefined, pages: dupDesc.map((p) => p.path) }),
      check({ id: "canonical", title: "Canonical tags", status: wrongCanon.length ? "fail" : share(noCanon, pages), impact: "medium", detail: wrongCanon.length ? `${n(wrongCanon.length, "page")} ${wrongCanon.length === 1 ? "points" : "point"} their canonical at another website.` : noCanon.length ? `${n(noCanon.length, "page")} ${noCanon.length === 1 ? "has" : "have"} no canonical tag, so copies with tracking codes can compete with the real page.` : "Pages name their main address.", fix: wrongCanon.length || noCanon.length ? "Add <link rel=\"canonical\"> with the page's own full https address." : undefined, pages: [...wrongCanon, ...noCanon].map((p) => p.path) }),
      check({ id: "og", title: "Share preview (Open Graph)", status: share(noOg, pages), impact: "medium", detail: noOg.length ? `${n(noOg.length, "page")} ${noOg.length === 1 ? "lacks" : "lack"} og:title or og:image, so links shared on WhatsApp, LinkedIn or Facebook show up plain.` : "Shared links show a title and picture.", fix: noOg.length ? "Add og:title, og:description and a 1200×630 og:image to every page." : undefined, pages: noOg.map((p) => p.path) }),
      check({ id: "twitter", title: "X (Twitter) card", status: home.twitterCard ? "pass" : "warn", impact: "low", detail: home.twitterCard ? "A twitter:card tag is set." : "No twitter:card tag, so posts on X show a small plain link.", fix: home.twitterCard ? undefined : "Add <meta name=\"twitter:card\" content=\"summary_large_image\">." }),
      check({ id: "lang", title: "Page language", status: home.lang ? "pass" : "warn", impact: "low", value: home.lang || "missing", detail: home.lang ? `The site declares its language (${home.lang}).` : "The <html> tag does not say what language the page is in.", fix: home.lang ? undefined : "Add lang=\"en\" (or your language) to the <html> tag." }),
      check({ id: "favicon", title: "Site icon", status: home.favicon ? "pass" : "warn", impact: "low", detail: home.favicon ? "A favicon is set; Google shows it beside your results." : "No favicon, so Google shows a blank globe beside your results.", fix: home.favicon ? undefined : "Add a square icon, at least 48×48, with <link rel=\"icon\">." }),
      check({ id: "noindex", title: "Pages hidden from Google", status: noIndex.length ? "fail" : "pass", impact: "high", detail: noIndex.length ? `${n(noIndex.length, "page")} tell search engines not to list them (noindex).` : "No page is hidden from search.", fix: noIndex.length ? "Remove the noindex tag from pages that should be found." : undefined, pages: noIndex.map((p) => p.path) }),
    ]);
  }

  // 3. Technical
  {
    const https = home.url.startsWith("https:");
    const upgrades = plain.url.startsWith("https:");
    const slow = pages.filter((p) => p.ms > 1500);
    const heavy = pages.filter((p) => p.bytes > 1_500_000);
    const mixed = pages.filter((p) => p.mixed > 0);
    const noViewport = pages.filter((p) => !p.viewport);
    const perf = speed?.performance;
    const lcp = speed?.field?.lcp ?? speed?.lcp;
    const cls = speed?.field?.cls ?? speed?.cls;
    sec("technical", "Technical", "Speed, security and whether the site works properly for people and crawlers.", [
      check({ id: "https", title: "Secure (https)", status: https ? "pass" : "fail", impact: "high", detail: https ? "The site loads over https." : "The site loads over plain http, and browsers mark it as not secure.", fix: https ? undefined : "Turn on an SSL certificate with your host and redirect every http address to https." }),
      check({ id: "upgrade", title: "http sends people to https", status: !https ? "info" : upgrades ? "pass" : "fail", impact: "medium", detail: upgrades ? "Typing the plain http address lands on the secure site." : "The plain http address does not redirect to https, so two versions of the site exist.", fix: upgrades ? undefined : "Add a permanent (301) redirect from http to https for every address." }),
      check({ id: "speed", title: "Phone speed score (Google)", status: perf === undefined ? "info" : perf >= 80 ? "pass" : perf >= 50 ? "warn" : "fail", impact: "high", value: perf === undefined ? "not measured" : `${perf}/100`, detail: perf === undefined ? "Google's speed test did not answer this time. Run the audit again later, or add a free PAGESPEED_API_KEY." : `Google scores the home page ${perf}/100 on a mid-range phone.${speed?.tbt ? ` Scripts block the page for ${secs(speed.tbt)}.` : ""}`, fix: perf !== undefined && perf < 80 ? "Compress and resize images (WebP, under 200 KB), lazy-load pictures below the fold, and remove unused scripts and chat widgets." : undefined }),
      check({ id: "lcp", title: "Main content appears fast (LCP)", status: lcp === undefined ? "info" : lcp <= 2500 ? "pass" : lcp <= 4000 ? "warn" : "fail", impact: "high", value: lcp === undefined ? "not measured" : secs(lcp), detail: lcp === undefined ? "Not measured." : `The largest thing on screen appears after ${secs(lcp)}${speed?.field?.lcp ? " for real visitors" : " in Google's test"}. Google wants under 2.5 s.`, fix: lcp !== undefined && lcp > 2500 ? "Make the hero image smaller and preload it, and serve the site from a CDN close to your customers." : undefined }),
      check({ id: "cls", title: "Page does not jump while loading (CLS)", status: cls === undefined ? "info" : cls <= 0.1 ? "pass" : cls <= 0.25 ? "warn" : "fail", impact: "medium", value: cls === undefined ? "not measured" : cls.toFixed(2), detail: cls === undefined ? "Not measured." : `Layout shift is ${cls.toFixed(2)}; Google wants 0.1 or less.`, fix: cls !== undefined && cls > 0.1 ? "Give images and embeds a fixed width and height, and reserve space for banners and fonts." : undefined }),
      check({ id: "server", title: "Server answers quickly", status: share(slow, pages), impact: "medium", value: secs(Math.round(pages.reduce((s, p) => s + p.ms, 0) / pages.length)), detail: slow.length ? `${n(slow.length, "page")} took over 1.5 s before the first byte arrived.` : "Pages start arriving quickly.", fix: slow.length ? "Turn on page caching, or move to faster hosting." : undefined, pages: slow.map((p) => p.path) }),
      check({ id: "weight", title: "Page size", status: share(heavy, pages), impact: "low", detail: heavy.length ? `${n(heavy.length, "page")} send over 1.5 MB of HTML alone.` : "HTML is a sensible size.", fix: heavy.length ? "Move inline data and scripts out of the HTML." : undefined, pages: heavy.map((p) => p.path) }),
      check({ id: "mixed", title: "No insecure files on secure pages", status: mixed.length ? "fail" : "pass", impact: "medium", detail: mixed.length ? `${n(mixed.length, "page")} load pictures or scripts over http, which browsers block or warn about.` : "Every file loads securely.", fix: mixed.length ? "Change those file addresses to https." : undefined, pages: mixed.map((p) => p.path) }),
      check({ id: "mobile", title: "Set up for phones", status: noViewport.length ? "fail" : "pass", impact: "high", detail: noViewport.length ? `${n(noViewport.length, "page")} ${noViewport.length === 1 ? "has" : "have"} no viewport tag and show tiny on phones.` : "Pages are set up for phones.", fix: noViewport.length ? "Add <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">." : undefined, pages: noViewport.map((p) => p.path) }),
      check({ id: "broken", title: "No broken links", status: brokenInternal.length ? (brokenInternal.length > 3 ? "fail" : "warn") : brokenExternal.length ? "warn" : "pass", impact: "high", value: `${brokenInternal.length + brokenExternal.length} of ${internalStatus.length + externalStatus.length}`, detail: brokenInternal.length + brokenExternal.length ? `Found ${n(brokenInternal.length, "broken link")} inside the site and ${brokenExternal.length} to other sites: ${[...brokenInternal, ...brokenExternal].slice(0, 4).map((l) => new URL(l.u).pathname + (l.s ? ` (${l.s})` : "")).join(", ")}.` : `Checked ${internalStatus.length + externalStatus.length} links; all work.`, fix: brokenInternal.length + brokenExternal.length ? "Fix or remove them, or redirect the old addresses to the right pages." : undefined }),
      check({ id: "404", title: "Missing pages say so (real 404)", status: notFound === 404 || notFound === 410 ? "pass" : "warn", impact: "low", value: String(notFound || "no answer"), detail: notFound === 404 || notFound === 410 ? "A made-up address correctly returns 404." : `A made-up address returned ${notFound || "nothing"} instead of 404, so Google may list empty pages.`, fix: notFound === 404 || notFound === 410 ? undefined : "Make unknown addresses return a 404 status with a helpful page." }),
      check({ id: "status", title: "Pages load without errors", status: pages.some((p) => p.status >= 400) ? "fail" : "pass", impact: "high", detail: `${n(pages.length, "page")} read; ${pages.filter((p) => p.redirected).length} reached through a redirect.`, pages: pages.filter((p) => p.status >= 400).map((p) => p.path) }),
    ]);
  }

  // 4. Keywords
  {
    const covered = ideas.filter((i) => i.covered).length;
    const brand = new Set([name.toLowerCase(), host.replace(/^www\./, "").split(".")[0].toLowerCase()]);
    const topics = top.filter((k) => ![...brand].some((b) => k.includes(b) || b.includes(k)));
    const homeHas = topics.slice(0, 10).some((k) => home.title.toLowerCase().includes(k));
    const local = ideas.filter((i) => i.intent === "local");
    sec("keywords", "Keywords", "Which searches the site can win, and which it is missing. Estimated from the site itself; no paid search-volume data.", [
      check({ id: "coverage", title: "Searches the site already targets", status: !ideas.length ? "info" : covered / ideas.length >= 0.6 ? "pass" : covered / ideas.length >= 0.3 ? "warn" : "fail", impact: "high", value: ideas.length ? `${covered} of ${ideas.length}` : "not estimated", detail: ideas.length ? `Of ${ideas.length} likely customer searches, ${covered} have a page aimed at them.` : "Could not estimate keywords this time.", fix: ideas.length && covered < ideas.length ? "Work through the gaps below: each one is a title change or a new page." : undefined }),
      check({ id: "home-phrase", title: "Home title says what you do", status: homeHas ? "pass" : "fail", impact: "high", value: home.title || "no title", detail: homeHas ? "The home page title uses one of the site's main phrases." : "The home page title does not use any phrase the site is about, so Google has to guess.", fix: homeHas ? undefined : `Lead the home title with what you do, like “${topics.find((k) => k.includes(" ")) ?? topics[0] ?? "your service"} | ${name}”.` }),
      check({ id: "buy", title: "Pages for people ready to buy", status: ideas.some((i) => i.intent === "buy" && i.covered) ? "pass" : ideas.length ? "warn" : "info", impact: "medium", detail: ideas.some((i) => i.intent === "buy" && i.covered) ? "At least one page targets people ready to act." : "No page clearly targets people ready to buy or book.", fix: ideas.some((i) => i.intent === "buy" && i.covered) ? undefined : "Make a page per service or product with price, what is included and a booking button." }),
      check({ id: "local", title: "Local searches", status: !local.length ? "info" : local.some((i) => i.covered) ? "pass" : "warn", impact: "medium", detail: !local.length ? "The site does not name a place, so local search was not judged." : local.some((i) => i.covered) ? "Local searches are targeted." : "The site names a place but no page targets searches like “near me” or the city name.", fix: local.length && !local.some((i) => i.covered) ? "Put the city in titles and headings, and keep a Google Business Profile with the same name, address and phone." : undefined }),
    ]);
  }

  // 5. AI and LLM search
  {
    const blocked = AI_BOTS.filter(([bot]) => !robots.allowed(bot));
    const types = new Set(pages.flatMap((p) => p.schemaTypes));
    const org = [...types].some((t) => /Organization|LocalBusiness|Corporation|ProfessionalService|Store|Restaurant/i.test(t));
    const faq = types.has("FAQPage") || pages.some((p) => p.questions >= 3);
    const sameAs = [...new Set(pages.flatMap((p) => p.sameAs))];
    const jsOnly = pages.filter((p) => p.words < 120);
    const about = pages.some((p) => /about|story|who-we-are|team/i.test(p.path));
    const contact = pages.some((p) => p.forms > 0 || p.contacts > 0);
    const hasLlms = llms.status === 200 && llms.text.trim().length > 20 && !/<html/i.test(llms.text);
    sec("ai", "AI and LLM search", "Whether ChatGPT, Claude, Perplexity and Google's AI answers can read, trust and quote the business.", [
      check({ id: "bots", title: "AI assistants are allowed in", status: !blocked.length ? "pass" : blocked.length >= 4 ? "fail" : "warn", impact: "high", value: `${AI_BOTS.length - blocked.length} of ${AI_BOTS.length}`, detail: blocked.length ? `robots.txt blocks ${blocked.map(([b, o]) => `${b} (${o})`).join(", ")}. Those assistants cannot read or recommend the site.` : "robots.txt lets every major AI crawler read the site.", fix: blocked.length ? "Unless you mean to opt out, remove the Disallow rules for these crawlers." : undefined }),
      check({ id: "llms", title: "llms.txt guide for AI", status: hasLlms ? "pass" : "warn", impact: "low", detail: hasLlms ? "The site publishes /llms.txt." : "No /llms.txt. It is a short plain-text guide that tells AI tools what the business is and which pages matter.", fix: hasLlms ? undefined : "Publish /llms.txt: one line on what you do, then links to your key pages with a sentence each." }),
      check({ id: "entity", title: "Business described in structured data", status: org ? "pass" : "fail", impact: "high", value: [...types].slice(0, 5).join(", ") || "none", detail: org ? "Organization or LocalBusiness structured data tells machines the name, logo and contact details." : "No Organization or LocalBusiness structured data, so AI tools guess your name, location and what you do.", fix: org ? undefined : "Add Organization (or LocalBusiness) JSON-LD with name, logo, url, address, phone and sameAs links to your social profiles." }),
      check({ id: "sameas", title: "Social profiles linked to the brand", status: sameAs.length >= 2 ? "pass" : sameAs.length ? "warn" : "fail", impact: "medium", value: String(sameAs.length), detail: sameAs.length ? `Structured data links ${n(sameAs.length, "profile")} to the business.` : "No sameAs links, so AI tools cannot be sure your Instagram, LinkedIn and site are the same business.", fix: sameAs.length >= 2 ? undefined : "List every official profile in the sameAs field of your Organization JSON-LD." }),
      check({ id: "answers", title: "Answers to real questions", status: faq ? "pass" : "warn", impact: "medium", detail: faq ? "The site answers questions in question-and-answer form, which AI answers quote directly." : "No FAQ section or question-style headings. AI answers prefer pages that answer a question in the first sentence.", fix: faq ? undefined : "Add an FAQ with the 6 to 10 questions customers really ask, each answered in 2 or 3 sentences, plus FAQPage JSON-LD." }),
      check({ id: "html-text", title: "Words are in the HTML, not only scripts", status: share(jsOnly, pages, 0.3), impact: "high", detail: jsOnly.length ? `${n(jsOnly.length, "page")} ${jsOnly.length === 1 ? "shows" : "show"} under 120 words before scripts run. Most AI crawlers do not run scripts, so they see an empty page.` : "Text is in the HTML, readable without running scripts.", fix: jsOnly.length ? "Render pages on the server (or pre-render them) so the words are in the HTML." : undefined, pages: jsOnly.map((p) => p.path) }),
      check({ id: "trust", title: "Who is behind it is clear", status: about && contact ? "pass" : about || contact ? "warn" : "fail", impact: "medium", detail: about && contact ? "There is an about page and a way to get in touch." : `Missing ${[!about && "an about page", !contact && "a contact form, email or phone"].filter(Boolean).join(" and ")}. AI tools and Google weigh who stands behind a site.`, fix: about && contact ? undefined : "Add an about page with real names and history, and show contact details on every page." }),
      check({ id: "wikidata", title: "Known as an entity", status: wiki ? "pass" : "info", impact: "low", value: wiki ? "found" : "not found", detail: wiki ? `Wikidata lists ${wiki}.` : "No Wikidata entry found. Not essential, but well-known entities get cited more by AI tools.", fix: wiki ? undefined : "Once the business has press coverage, a Wikidata entry with your website and profiles helps machines recognise it." }),
    ]);
  }

  // 6. robots.txt and sitemap
  {
    const blocksAll = robotsFound && !robots.allowed("Googlebot");
    const inSitemap = pages.filter((p) => sitemap.urls.some((u) => u.replace(/\/$/, "") === p.url.replace(/\/$/, "")));
    const stale = sitemap.newest ? Date.now() - sitemap.newest.getTime() > 180 * 86_400_000 : false;
    const httpInMap = sitemap.urls.filter((u) => u.startsWith("http:")).length;
    sec("crawl", "robots.txt and sitemap", "The two files that tell search engines what to read and where to find it.", [
      check({ id: "robots", title: "robots.txt published", status: robotsFound ? "pass" : "warn", impact: "medium", detail: robotsFound ? "robots.txt is published." : "No robots.txt. Crawlers still visit, but you cannot point them at your sitemap or keep them out of private areas.", fix: robotsFound ? undefined : "Publish /robots.txt with “User-agent: *”, “Allow: /” and a Sitemap: line." }),
      check({ id: "robots-open", title: "Search engines are let in", status: blocksAll ? "fail" : "pass", impact: "high", detail: blocksAll ? "robots.txt blocks Google from the whole site." : "Google is allowed to read the site.", fix: blocksAll ? "Remove “Disallow: /” for User-agent: * or Googlebot." : undefined }),
      check({ id: "robots-sitemap", title: "robots.txt points to the sitemap", status: robots.sitemaps.length ? "pass" : "warn", impact: "low", detail: robots.sitemaps.length ? `robots.txt lists ${n(robots.sitemaps.length, "sitemap")}.` : "robots.txt does not say where the sitemap is.", fix: robots.sitemaps.length ? undefined : `Add “Sitemap: ${finalOrigin}/sitemap.xml” to robots.txt.` }),
      check({ id: "sitemap", title: "Sitemap published", status: sitemap.found ? "pass" : "fail", impact: "high", value: sitemap.found ? n(sitemap.urls.length, "address", "addresses") : "missing", detail: sitemap.found ? `The sitemap lists ${n(sitemap.urls.length, "address", "addresses")}.` : "No sitemap at /sitemap.xml or in robots.txt, so new pages are found slowly.", fix: sitemap.found ? undefined : "Publish /sitemap.xml (most site builders have a setting) and submit it in Google Search Console." }),
      check({ id: "sitemap-ok", title: "Sitemap addresses work", status: !sitemap.found ? "info" : brokenSitemap.length ? "fail" : "pass", impact: "medium", value: sitemap.found ? `${sitemapStatus.length - brokenSitemap.length} of ${sitemapStatus.length} checked` : undefined, detail: brokenSitemap.length ? `${n(brokenSitemap.length, "address", "addresses")} in the sitemap fail: ${brokenSitemap.slice(0, 3).map((l) => new URL(l.u).pathname).join(", ")}.` : sitemap.found ? "Every sampled sitemap address loads." : "No sitemap to check.", fix: brokenSitemap.length ? "Remove dead addresses from the sitemap, or regenerate it." : undefined }),
      check({ id: "sitemap-cover", title: "Real pages are in the sitemap", status: !sitemap.found ? "info" : inSitemap.length / pages.length >= 0.7 ? "pass" : "warn", impact: "medium", value: sitemap.found ? `${inSitemap.length} of ${pages.length}` : undefined, detail: sitemap.found ? `${inSitemap.length} of the ${pages.length} pages we read are in the sitemap.` : "No sitemap to compare.", fix: sitemap.found && inSitemap.length / pages.length < 0.7 ? "Make sure every public page is in the sitemap, with its final https address." : undefined, pages: pages.filter((p) => !inSitemap.includes(p)).map((p) => p.path) }),
      check({ id: "sitemap-fresh", title: "Sitemap shows recent updates", status: !sitemap.found ? "info" : !sitemap.newest ? "warn" : stale ? "warn" : "pass", impact: "low", value: sitemap.newest ? sitemap.newest.toISOString().slice(0, 10) : undefined, detail: !sitemap.newest ? "The sitemap gives no lastmod dates, so Google cannot tell what changed." : stale ? "Nothing in the sitemap has changed for over six months." : "The sitemap shows recent changes.", fix: sitemap.found && (!sitemap.newest || stale) ? "Include lastmod dates, and update key pages at least every few months." : undefined }),
      check({ id: "sitemap-https", title: "Sitemap uses https addresses", status: httpInMap ? "warn" : sitemap.found ? "pass" : "info", impact: "low", detail: httpInMap ? `${httpInMap} sitemap addresses use plain http.` : "Sitemap addresses are https.", fix: httpInMap ? "List only the final https addresses." : undefined }),
    ]);
  }

  // 7. Off-page
  {
    const socials = [...new Set(pages.flatMap((p) => p.socials).map((s) => s.replace(/\/$/, "")))];
    const years = age ? (Date.now() - age.getTime()) / (365.25 * 86_400_000) : undefined;
    sec("offpage", "Off-page", "Signals from outside the site: how established the domain is and how the brand shows up elsewhere.", [
      check({ id: "age", title: "Domain age", status: years === undefined ? "info" : years >= 2 ? "pass" : "warn", impact: "low", value: years === undefined ? "unknown" : years >= 1 ? `${Math.floor(years)} years` : "under a year", detail: years === undefined ? "The registry did not share the registration date." : years >= 2 ? `Registered ${age!.getFullYear()}; an established domain.` : "A young domain. Trust builds as other sites link to it.", fix: years !== undefined && years < 2 ? "Earn links from local directories, partners, press and industry lists." : undefined }),
      check({ id: "authority", title: "Domain authority (Open PageRank)", status: rank === undefined ? "info" : rank >= 4 ? "pass" : rank >= 2 ? "warn" : "fail", impact: "medium", value: rank === undefined ? "not measured" : `${rank.toFixed(1)}/10`, detail: rank === undefined ? "Add a free OPENPAGERANK_API_KEY to measure how many sites link here. Full backlink lists need a paid source." : `Open PageRank scores the domain ${rank.toFixed(1)} out of 10, from links found across the web.`, fix: rank !== undefined && rank < 4 ? "Get listed where customers look: Google Business Profile, industry directories, partner sites, podcasts and local press." : undefined }),
      check({ id: "socials", title: "Social profiles linked from the site", status: socials.length >= 2 ? "pass" : socials.length ? "warn" : "fail", impact: "medium", value: String(socials.length), detail: socials.length ? `The site links to ${socials.map((s) => new URL(s).host.replace(/^www\./, "").split(".")[0]).join(", ")}.` : "The site links to no social profiles.", fix: socials.length >= 2 ? undefined : "Link your active profiles in the footer, and keep the name and logo the same everywhere." }),
      check({ id: "outbound", title: "Links out to trusted sources", status: allExternal.length ? "pass" : "info", impact: "low", value: String(allExternal.length), detail: allExternal.length ? `The site links to ${n(allExternal.length, "outside page")}, such as partners and sources.` : "The site links to no outside sources.", fix: allExternal.length ? undefined : "Link to partners, certifications and press mentions; it shows you are part of a real network." }),
    ]);
  }

  const weights: Record<string, number> = { onpage: 20, meta: 15, technical: 20, keywords: 10, ai: 15, crawl: 10, offpage: 10 };
  const score = Math.round(sections.reduce((s, x) => s + x.score * (weights[x.id] ?? 10), 0) / sections.reduce((s, x) => s + (weights[x.id] ?? 10), 0));

  const { summary, fixes: topFixes } = await summarise(`${host} (${name})`, score, sections, "a senior SEO consultant");

  return {
    kind: "seo",
    url: home.url,
    host,
    checkedAt: new Date().toISOString(),
    score,
    summary,
    sections,
    topFixes,
    pages: pages.map((p) => ({ path: p.path, url: p.url, status: p.status, title: p.title, description: p.description, h1: p.h1[0] ?? "", words: p.words, ms: p.ms, kb: Math.round(p.bytes / 1024) })),
    keywords: { phrases: ranked.slice(0, 20).map(([phrase, count]) => ({ phrase, count: Math.round(count) })), ideas },
    speed,
    robots: { found: robotsFound, aiBots: AI_BOTS.map(([bot, owner]) => ({ bot, owner, allowed: robots.allowed(bot) })), sitemaps: robots.sitemaps },
    sitemap: { found: !!sitemap.found, urls: sitemap.urls.length, checked: sitemapStatus.length, broken: brokenSitemap.length, newest: sitemap.newest?.toISOString().slice(0, 10) },
    offPage: { domainAge: age?.toISOString().slice(0, 10), pageRank: rank, socials: [...new Set(pages.flatMap((p) => p.socials))], wikidata: wiki },
  };
}
