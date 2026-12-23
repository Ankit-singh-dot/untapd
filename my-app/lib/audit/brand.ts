import "server-only";
import sharp from "sharp";
import { z } from "zod";
import { askJson } from "@/lib/ai";
import { brandColours, brandFonts, collectPictures, contactSheet, fetchCss, fetchLogo, logoColours, pickPages, rankCandidates, readPage, type ParsedPage } from "@/lib/site";
import { discoverInstagram, type DiscoveredAccount, type DiscoveredMedia } from "@/lib/social/instagram-discovery";
import { brandName } from "./crawl";
import { pick, strings, summarise } from "./summary";
import { scoreChecks, type BrandIdentity, type BrandReading, type BrandReport, type Check, type InstagramPost, type InstagramSnapshot, type Section, type Strategy } from "./types";

const dataUrl = (buf: Buffer, type = "image/jpeg") => `data:${type};base64,${buf.toString("base64")}`;
const thumb = async (buf: Buffer, size = 320) => sharp(buf).resize(size, size, { fit: "cover" }).jpeg({ quality: 72 }).toBuffer();

/** Big numbers a site uses as proof: "65 startups", "₹2 crore raised", "10+ years". Years and phone numbers are left out. */
export function proofPoints(texts: string[]) {
  const seen = new Set<string>();
  const out: { figure: string; context: string }[] = [];
  // A number standing on its own (not "SVC63"), with a unit, a sign, or a plain lower-case word after it ("65 startups").
  const pattern = /(?<![\p{L}\d])(?:₹|\$|€|£|rs\.?\s?)?\d[\d,.]*\s?(?:\+|%|x|k|m|mn|cr|crore|lakh|lakhs|million|billion)?\+?(?=\s|$|[,.;:!?)])/giu;
  for (const text of texts) {
    for (const sentence of text.split(/(?<=[.!?])\s+|\s{2,}|•|\|/)) {
      if (sentence.length < 12 || sentence.length > 220) continue;
      for (const m of sentence.matchAll(pattern)) {
        const figure = m[0].trim();
        const digits = figure.replace(/[^\d]/g, "");
        if (!digits || digits.length > 9 || /^0/.test(digits)) continue; // "0+" counters before their animation, "02" section labels
        const value = Number(digits);
        if (/^(19|20)\d\d$/.test(digits) && !/[%+x]/i.test(figure)) continue; // a year
        if (value < 2 && !/%/.test(figure)) continue;
        const after = sentence.slice((m.index ?? 0) + m[0].length, (m.index ?? 0) + m[0].length + 60).trim();
        const unit = /[%+₹$€£]|\d\s?(k|m|mn|cr|crore|lakh|lakhs|million|billion|x)$/i.test(figure);
        if (!unit && !/^\p{Ll}/u.test(after)) continue; // "Dhamaal 4 Salman" is a title, not a claim
        const key = digits;
        if (seen.has(key)) continue;
        seen.add(key);
        // Stat cards run together in the page text, so the label is the few words after the figure, up to the next number.
        const label = after.split(/\s+(?=[₹$€£]?\d)/)[0].split(/\s+/).slice(0, 5).join(" ").replace(/[\s·|,–—-]+$/, "");
        const before = sentence.slice(0, m.index ?? 0).trim().split(/\s+/).slice(-4).join(" ");
        if (!unit && label.split(" ").length < 2) continue; // "6 months" is a duration, not a claim
        const context = label.length >= 6 ? label : `${before} ${figure}`.trim();
        out.push({ figure, context: context.slice(0, 80) });
        if (out.length >= 10) return out;
      }
    }
  }
  return out;
}

// ---- Colour ----

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const hex = ([r, g, b]: number[]) => "#" + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
const grey = ([r, g, b]: number[]) => Math.max(r, g, b) - Math.min(r, g, b) < 24 || Math.max(r, g, b) < 35 || Math.min(r, g, b) > 230;
const distance = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

async function dominant(buf: Buffer) {
  const { dominant: d } = await sharp(buf).resize(64, 64, { fit: "cover" }).stats();
  return [d.r, d.g, d.b];
}

/** Share of the feed's strong colours that sit close to a brand colour. Greys, black and white are ignored. */
function colourMatch(feed: number[][], palette: string[]) {
  const strong = feed.filter((c) => !grey(c));
  const brand = palette.map(rgb).filter((c) => !grey(c));
  if (!strong.length || !brand.length) return undefined;
  return strong.filter((c) => brand.some((b) => distance(c, b) < 90)).length / strong.length;
}

// ---- Instagram ----

const TYPE: Record<string, string> = { REELS: "Reels", CAROUSEL_ALBUM: "Carousels", IMAGE: "Photos", VIDEO: "Videos" };
const kind = (m: DiscoveredMedia) => TYPE[m.media_product_type === "REELS" ? "REELS" : m.media_type] ?? "Posts";

async function snapshot(acc: DiscoveredAccount, tz: string): Promise<{ snap: InstagramSnapshot; sheet: Buffer | null }> {
  const media = acc.media?.data ?? [];
  const followers = acc.followers_count ?? 0;
  const eng = (m: DiscoveredMedia) => (m.like_count ?? 0) + (m.comments_count ?? 0);
  const times = media.map((m) => new Date(m.timestamp).getTime()).sort((a, b) => b - a);
  const spanDays = times.length > 1 ? Math.max(7, (times[0] - times[times.length - 1]) / 86_400_000) : 30;
  const perWeek = media.length > 1 ? Math.round(((media.length - 1) / spanDays) * 7 * 10) / 10 : media.length ? 0.2 : 0;
  const avgLikes = media.length ? Math.round(media.reduce((s, m) => s + (m.like_count ?? 0), 0) / media.length) : 0;
  const avgComments = media.length ? Math.round((media.reduce((s, m) => s + (m.comments_count ?? 0), 0) / media.length) * 10) / 10 : 0;
  const engagement = followers && media.length ? Math.round((media.reduce((s, m) => s + eng(m), 0) / media.length / followers) * 1000) / 10 : 0;

  const mixCount = new Map<string, number>();
  media.forEach((m) => mixCount.set(kind(m), (mixCount.get(kind(m)) ?? 0) + 1));
  const mix = [...mixCount].map(([type, c]) => ({ type, share: Math.round((c / Math.max(1, media.length)) * 100) })).sort((a, b) => b.share - a.share);

  // Best day and hour by average engagement, in the workspace's time zone.
  const by = (fmt: Intl.DateTimeFormatOptions) => {
    const f = new Intl.DateTimeFormat("en-GB", { ...fmt, timeZone: tz });
    const g = new Map<string, { sum: number; n: number }>();
    media.forEach((m) => { const k = f.format(new Date(m.timestamp)); const v = g.get(k) ?? { sum: 0, n: 0 }; v.sum += eng(m); v.n++; g.set(k, v); });
    return [...g].filter(([, v]) => v.n >= 2).sort((a, b) => b[1].sum / b[1].n - a[1].sum / a[1].n)[0]?.[0];
  };
  const bestHour = by({ hour: "numeric", hour12: true });

  const tags = new Map<string, number>();
  media.forEach((m) => (m.caption?.match(/#[\p{L}\p{N}_]+/gu) ?? []).forEach((t) => tags.set(t.toLowerCase(), (tags.get(t.toLowerCase()) ?? 0) + 1)));

  const recentMedia = media.slice(0, 12);
  const pictures: (Buffer | null)[] = await Promise.all(recentMedia.map(async (m): Promise<Buffer | null> => {
    const src = m.media_type === "VIDEO" ? m.thumbnail_url : m.media_url ?? m.thumbnail_url;
    if (!src) return null;
    try {
      const res = await fetch(src, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) return null;
      return Buffer.from(await res.arrayBuffer());
    } catch {
      return null;
    }
  }));
  const thumbs = await Promise.all(pictures.map((p) => (p ? thumb(p, 240).catch(() => null) : null)));
  const colours = (await Promise.all(pictures.map((p) => (p ? dominant(p).catch(() => null) : null)))).filter((c): c is number[] => !!c);
  const post = (m: DiscoveredMedia, i?: number): InstagramPost => ({
    id: m.id, type: kind(m), caption: (m.caption ?? "").slice(0, 280), likes: m.like_count ?? 0, comments: m.comments_count ?? 0, when: m.timestamp, link: m.permalink,
    thumb: i !== undefined && thumbs[i] ? dataUrl(thumbs[i]!) : undefined,
  });
  const recent = recentMedia.map((m, i) => post(m, i));
  const top = [...media].sort((a, b) => eng(b) - eng(a)).slice(0, 6).map((m) => recent.find((r) => r.id === m.id) ?? post(m));
  const sheetPictures = pictures.filter((p): p is Buffer => !!p).slice(0, 12).map((data) => ({ data }));

  return {
    snap: {
      username: acc.username, name: acc.name, bio: acc.biography, website: acc.website,
      followers, following: acc.follows_count ?? 0, posts: acc.media_count ?? media.length,
      picture: acc.profile_picture_url, perWeek, engagement, avgLikes, avgComments, mix,
      bestDay: by({ weekday: "long" }), bestHour,
      hashtags: [...tags].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([tag, count]) => ({ tag, count })),
      recent, top, colours: colours.map(hex),
    },
    sheet: sheetPictures.length >= 3 ? await contactSheet(sheetPictures) : null,
  };
}

// ---- What the model reads ----

const readingSchema = z.record(z.string(), z.unknown()).transform((o) => ({
  promise: pick(o, "promise", "value_proposition", "valueProposition", "offer") ?? "",
  audience: pick(o, "audience", "target_audience", "targetAudience") ?? "",
  tone: pick(o, "tone", "voice") ?? "",
  clarity: Math.max(1, Math.min(10, Number(o.clarity ?? o.clarity_score ?? 5) || 5)),
  strengths: strings(o.strengths).slice(0, 4),
  gaps: strings(o.gaps ?? o.weaknesses).slice(0, 4),
}));

const visualSchema = z.record(z.string(), z.unknown()).transform((o) => ({
  visual: pick(o, "visual", "style", "look") ?? "",
  themes: strings(o.themes ?? o.topics).slice(0, 6),
  audienceFromPosts: pick(o, "audience", "audienceFromPosts", "who") ?? "",
  consistent: o.consistent === true || o.consistent === "true",
}));

const strategySchema = z.record(z.string(), z.unknown()).transform((o): Strategy => {
  const list = (v: unknown) => (Array.isArray(v) ? (v.filter((x) => x && typeof x === "object") as Record<string, unknown>[]) : []);
  return {
    positioning: pick(o, "positioning", "position") ?? "",
    pillars: list(o.pillars).map((p) => ({ name: pick(p, "name", "title") ?? "", why: pick(p, "why", "reason") ?? "", ideas: strings(p.ideas ?? p.posts).slice(0, 4) })).filter((p) => p.name).slice(0, 4),
    thirtyDays: list(o.thirtyDays ?? o.plan ?? o.weeks).map((w, i) => ({ week: pick(w, "week", "title") ?? `Week ${i + 1}`, focus: pick(w, "focus", "goal") ?? "", actions: strings(w.actions ?? w.tasks).slice(0, 4) })).slice(0, 4),
    quickWins: strings(o.quickWins ?? o.quick_wins).slice(0, 6),
  };
});

// ---- The audit ----

export async function runBrandAudit(address: string, opts: {
  businessName?: string;
  tz: string;
  instagram?: { handle: string; base: string; ownId: string; token: string } | null;
  instagramNote?: string;
  brainContext?: {
    archetype?: string;
    ticketSize?: string;
    salesMotion?: string;
    objection?: string;
    competitors?: { name: string; says: string; gaps: string[] }[];
  };
}): Promise<BrandReport> {
  let home: ParsedPage;
  try {
    home = await readPage(address);
  } catch {
    throw new Error(`We could not open ${new URL(address).hostname}. It may be down or blocking automatic visits.`);
  }
  const host = new URL(home.page.url).host;
  const others = (await Promise.all(pickPages(home.links, home.page.url, 3).map((l) => readPage(l).catch(() => null)))).filter((p): p is ParsedPage => !!p);
  const all = [home, ...others];

  const igJob = opts.instagram
    ? discoverInstagram(opts.instagram.base, opts.instagram.ownId, opts.instagram.token, opts.instagram.handle).then((a) => snapshot(a, opts.tz)).then((r) => ({ ...r, error: "" }), (e: Error) => ({ snap: null, sheet: null, error: e.message }))
    : Promise.resolve({ snap: null, sheet: null, error: opts.instagramNote ?? "" });

  const [css, logo] = await Promise.all([fetchCss(all.flatMap((p) => p.stylesheets)), fetchLogo(home.logos)]);
  const fromLogo = logo ? await logoColours(logo) : [];
  const everything = `${css}\n${all.map((p) => p.inlineCss).join("\n")}`;
  const colours = brandColours(everything, home.themeColor, fromLogo);
  const fonts = brandFonts(everything, all.flatMap((p) => p.stylesheets));
  const pictures: string[] = [];
  for await (const p of collectPictures(rankCandidates(all.flatMap((a) => a.images)), 6, 18)) pictures.push(dataUrl(await thumb(p.data)));
  const proof = proofPoints(all.map((p) => p.page.text));
  const socials = [...new Set(all.flatMap((p) => p.socials))];
  const name = opts.businessName || brandName(home.page.title, host);
  const identity: BrandIdentity = { name, logo: logo ? dataUrl(await sharp(logo).resize(256, 256, { fit: "inside" }).png().toBuffer(), "image/png") : undefined, colours, fonts, pictures, proof, socials };

  const ig = await igJob;
  const social = ig.snap;

  const siteText = all.map((p) => `PAGE ${p.page.path}\nTITLE: ${p.page.title}\nHEADINGS: ${p.page.headings.slice(0, 8).join(" | ")}\nTEXT: ${p.page.text.slice(0, 900)}`).join("\n\n");
  const reading: BrandReading = await askJson(readingSchema,
    `You are a brand strategist. Read this website and judge the brand message as a first-time visitor would.
Return JSON exactly like {"promise": "the core promise in one sentence, in the site's own terms", "audience": "who it is for, specifically", "tone": "3 or 4 words", "clarity": 7, "strengths": ["..."], "gaps": ["..."]}.
clarity is 1 to 10: can a stranger tell in five seconds what they offer, for whom, and why choose them. strengths and gaps: 3 each, concrete, under 20 words. Use only what the site says.
${social ? `Their Instagram bio: "${social.bio ?? ""}"` : ""}

${siteText}`, { job: "think", maxTokens: 1200, temperature: 0.3 }).catch(() => ({ promise: "", audience: "", tone: "", clarity: 5, strengths: [], gaps: [] }));

  let consistentLook: boolean | undefined;
  if (ig.sheet) {
    const seen = await askJson(visualSchema,
      `These are the latest Instagram posts of ${name}, numbered. Their brand colours are ${colours.join(", ")}.
Return JSON exactly like {"visual": "one or two sentences on the visual style", "themes": ["what the posts are about", "..."], "audience": "who these posts speak to", "consistent": true}.
consistent is true only if the posts share a recognisable look (colours, type, photo style) that fits the brand colours.`, { job: "see", image: ig.sheet, maxTokens: 700, temperature: 0.2 }).catch(() => null);
    if (seen) {
      reading.visual = seen.visual;
      reading.themes = seen.themes;
      reading.audienceFromPosts = seen.audienceFromPosts;
      consistentLook = seen.consistent;
    }
  }

  // ---- Checks ----
  const sections: Section[] = [];
  const sec = (id: string, title: string, about: string, checks: Check[]) => sections.push({ id, title, about, score: scoreChecks(checks), checks });
  const page = home.page;

  sec("identity", "Visual identity", "Logo, colours, type and pictures: whether the brand is recognisable at a glance.", [
    { id: "logo", title: "A clear logo", status: logo ? "pass" : "fail", impact: "high", detail: logo ? "We found the logo in the site header." : "We could not find a logo in the site header.", fix: logo ? undefined : "Put the logo top left on every page, as an image with “logo” in its name or alt text." },
    { id: "palette", title: "A defined colour palette", status: colours.length >= 2 && colours.length <= 6 ? "pass" : "warn", impact: "medium", value: colours.join(" "), detail: colours.length >= 2 ? `The site uses ${colours.length} main colours consistently.` : "The site has no clear brand colour beyond black and white.", fix: colours.length >= 2 ? undefined : "Choose one strong brand colour and one accent, and use them for buttons, headings and posts." },
    { id: "fonts", title: "Consistent typefaces", status: fonts.length ? "pass" : "warn", impact: "low", value: fonts.join(", ") || "system fonts", detail: fonts.length ? `Headings and text use ${fonts.join(" and ")}.` : "The site uses default system fonts, which look like everyone else.", fix: fonts.length ? undefined : "Pick a distinctive heading font and a readable text font, and use only those two." },
    { id: "photos", title: "Real pictures of the business", status: pictures.length >= 4 ? "pass" : pictures.length ? "warn" : "fail", impact: "medium", value: String(pictures.length), detail: pictures.length >= 4 ? `The site carries ${pictures.length} real photos we could use.` : "Few real photos: the site leans on icons or stock-looking images.", fix: pictures.length >= 4 ? undefined : "Shoot 15 to 20 real photos: the team, the work, customers, the place. They outperform stock everywhere." },
    { id: "share", title: "Looks right when shared", status: page.hasOgImage ? "pass" : "warn", impact: "low", detail: page.hasOgImage ? "Links to the site show a branded preview picture." : "Links shared on WhatsApp or LinkedIn show no picture.", fix: page.hasOgImage ? undefined : "Add a branded 1200×630 share image (og:image)." },
  ]);

  sec("message", "Message", "Whether a stranger understands what you offer, for whom, and why you, within seconds.", [
    { id: "clarity", title: "Clear in five seconds", status: reading.clarity >= 7 ? "pass" : reading.clarity >= 5 ? "warn" : "fail", impact: "high", value: `${reading.clarity}/10`, detail: reading.promise ? `What a visitor takes away: “${reading.promise}”` : "We could not tell what the business offers from the home page.", fix: reading.clarity >= 7 ? undefined : "Rewrite the first screen: what you do, for whom, and the result, in one line under 12 words, then one proof point." },
    { id: "audience", title: "Speaks to a specific customer", status: reading.audience && !/everyone|anyone|businesses of all/i.test(reading.audience) ? "pass" : "warn", impact: "medium", value: reading.audience || "unclear", detail: reading.audience ? `Written for: ${reading.audience}.` : "The site does not say who it is for.", fix: reading.audience ? undefined : "Name the customer on the home page, like “for D2C founders raising their first round”." },
    { id: "proof", title: "Proof in numbers", status: proof.length >= 3 ? "pass" : proof.length ? "warn" : "fail", impact: "high", value: String(proof.length), detail: proof.length ? `The site backs itself with ${proof.length} figures, like “${proof[0].context}”.` : "No numbers, results or client counts on the site.", fix: proof.length >= 3 ? undefined : "Add 3 hard numbers near the top: clients served, results achieved, years, ratings." },
    { id: "cta", title: "An obvious next step", status: page.forms > 0 || page.contactLinks > 0 ? "pass" : "fail", impact: "high", detail: page.forms || page.contactLinks ? "Visitors can get in touch from the home page." : "No form, email, phone or WhatsApp link on the home page.", fix: page.forms || page.contactLinks ? undefined : "Add one clear button on the first screen, like “Book a 15-minute call”, and repeat it at the end." },
  ]);

  if (social) {
    const bioLink = !!social.website || /https?:\/\/|\.com|\.in|link in bio/i.test(social.bio ?? "");
    const reels = social.mix.find((m) => m.type === "Reels")?.share ?? 0;
    const avgTags = social.recent.length ? social.recent.reduce((s, p) => s + (p.caption.match(/#/g)?.length ?? 0), 0) / social.recent.length : 0;
    sec("social", "Instagram", `@${social.username}: ${social.followers.toLocaleString("en-IN")} followers, ${social.posts} posts.`, [
      { id: "frequency", title: "Posts often enough", status: social.perWeek >= 3 ? "pass" : social.perWeek >= 1 ? "warn" : "fail", impact: "high", value: `${social.perWeek}/week`, detail: `About ${social.perWeek} posts a week recently.`, fix: social.perWeek >= 3 ? undefined : "Post at least 3 times a week; plan a month ahead in the calendar so it does not slip." },
      { id: "engagement", title: "People respond", status: social.engagement >= 3 ? "pass" : social.engagement >= 1 ? "warn" : "fail", impact: "high", value: `${social.engagement}%`, detail: `Each post gets ${social.avgLikes} likes and ${social.avgComments} comments on average, ${social.engagement}% of followers.`, fix: social.engagement >= 3 ? undefined : "Lead with a hook in the first line and the first second, ask a question people can answer, and reply to every comment within the hour." },
      { id: "reels", title: "Uses Reels", status: reels >= 30 ? "pass" : reels ? "warn" : "fail", impact: "medium", value: `${reels}%`, detail: reels ? `${reels}% of recent posts are Reels.` : "No Reels recently; Reels reach people who do not follow you yet.", fix: reels >= 30 ? undefined : "Make a third of posts Reels: 15 to 30 seconds, with captions on screen." },
      { id: "bio", title: "Bio says what you do and links out", status: bioLink && (social.bio ?? "").length > 30 ? "pass" : "warn", impact: "medium", detail: social.bio ? `Bio: “${social.bio.slice(0, 120)}”` : "The bio is empty.", fix: bioLink && (social.bio ?? "").length > 30 ? undefined : "Write the bio as: what you do, for whom, one proof point, then a link to book or buy." },
      { id: "hashtags", title: "Sensible hashtags", status: avgTags >= 2 && avgTags <= 15 ? "pass" : "warn", impact: "low", value: `${avgTags.toFixed(1)}/post`, detail: avgTags ? `About ${avgTags.toFixed(1)} hashtags per post.` : "Posts carry no hashtags.", fix: avgTags >= 2 && avgTags <= 15 ? undefined : "Use 3 to 8 specific hashtags per post: your niche, your city, your brand tag." },
    ]);
  } else {
    sec("social", "Instagram", ig.error || "Add the brand's Instagram handle to include it.", [
      { id: "instagram", title: "Instagram read", status: "info", impact: "high", detail: ig.error || "No Instagram handle was given, so social media was not judged.", fix: "Add the handle and run the audit again. It must be a Business or Creator account." },
    ]);
  }

  {
    const match = social ? colourMatch(social.colours.map(rgb), colours) : undefined;
    const bare = host.replace(/^www\./, "").split(".")[0];
    const bioSite = social?.website ? social.website.toLowerCase().includes(bare) : undefined;
    const siteLinksIg = social ? socials.some((s) => s.toLowerCase().includes(`instagram.com/${social.username.toLowerCase()}`)) : socials.some((s) => s.includes("instagram.com"));
    sec("consistency", "Consistency", "Whether the website and social media feel like the same brand.", [
      { id: "colours", title: "Feed uses the brand colours", status: match === undefined ? "info" : match >= 0.5 || consistentLook ? "pass" : match >= 0.25 ? "warn" : "fail", impact: "medium", value: match === undefined ? undefined : `${Math.round(match * 100)}%`, detail: match === undefined ? "Not judged without Instagram posts." : `${Math.round(match * 100)}% of the feed's strong colours are close to the website's palette.${reading.visual ? ` ${reading.visual}` : ""}`, fix: match !== undefined && match < 0.5 && !consistentLook ? "Make 3 post templates in your brand colours and fonts and use them for most posts." : undefined },
      { id: "bio-site", title: "Instagram links to the website", status: bioSite === undefined ? (social ? "warn" : "info") : bioSite ? "pass" : "warn", impact: "high", detail: !social ? "Not judged without Instagram." : bioSite ? "The Instagram profile links to this website." : "The Instagram profile does not link to this website.", fix: social && !bioSite ? "Put the website, or a page on it, in the Instagram profile link." : undefined },
      { id: "site-ig", title: "Website links to Instagram", status: siteLinksIg ? "pass" : "warn", impact: "medium", detail: siteLinksIg ? "The website links to the Instagram profile." : "The website does not link to the Instagram profile.", fix: siteLinksIg ? undefined : "Add the Instagram link to the site footer and contact page." },
      { id: "name", title: "Same name everywhere", status: !social ? "info" : (social.name ?? social.username).toLowerCase().replace(/\s+/g, "").includes(name.toLowerCase().replace(/\s+/g, "").slice(0, 6)) ? "pass" : "warn", impact: "low", detail: social ? `Instagram name: “${social.name ?? social.username}”; website: “${name}”.` : "Not judged without Instagram.", fix: social ? "Use the same brand name on the website, Instagram and Google Business Profile." : undefined },
    ]);
  }

  const competitiveSchema = z.object({
    differentiationScore: z.coerce.number().min(1).max(10).catch(5),
    vsCompetitors: z.string().catch(""),
    trustSignals: z.array(z.string()).catch([]),
    missingTrust: z.array(z.string()).catch([]),
    objectionGaps: z.array(z.string()).catch([]),
  });

  const compRead = await askJson(
    competitiveSchema,
    `Audit the competitive differentiation, trust architecture, and buyer-objection coverage of ${name}.
Site summary: Promise="${reading.promise}". Audience="${reading.audience}". Proof found=${proof.map((p) => p.context).join("; ") || "none"}.
${opts.brainContext?.archetype ? `Model: ${opts.brainContext.archetype} | Ticket size: ${opts.brainContext.ticketSize ?? "unknown"} | Sales motion: ${opts.brainContext.salesMotion ?? "unknown"}` : ""}
${opts.brainContext?.objection ? `Known buyer objection: "${opts.brainContext.objection}"` : ""}
${opts.brainContext?.competitors?.length ? `Competitors:\n${opts.brainContext.competitors.map((c) => `- ${c.name}: says "${c.says}" | gaps: ${c.gaps.join("; ")}`).join("\n")}` : "No competitor profiles saved yet."}
Site text excerpt:\n${siteText.slice(0, 2600)}

Return JSON:
{
  "differentiationScore": 1 to 10,
  "vsCompetitors": "2 sentences on how sharp or generic their differentiation is vs category alternatives",
  "trustSignals": ["up to 4 real trust signals present on the site (e.g. client logos, named quotes, metrics, press)"],
  "missingTrust": ["up to 3 trust signals expected for this ticket size that are missing"],
  "objectionGaps": ["up to 3 buyer doubts/objections the site leaves unanswered"]
}`,
    { job: "think", maxTokens: 1100, temperature: 0.3 },
  ).catch(() => null);

  if (compRead) {
    sec("trust", "Trust & Differentiation", "Whether proof, credibility signals, and differentiation justify choosing you over competitors.", [
      {
        id: "differentiation",
        title: "Clear wedge against alternatives",
        status: compRead.differentiationScore >= 7 ? "pass" : compRead.differentiationScore >= 5 ? "warn" : "fail",
        impact: "high",
        value: `${compRead.differentiationScore}/10`,
        detail: compRead.vsCompetitors || "Positioning reads close to category defaults.",
        fix: compRead.differentiationScore < 7 ? "Lead with a concrete point of difference competitors cannot honestly claim." : undefined,
      },
      {
        id: "trust-signals",
        title: "Trust signals fit ticket size",
        status: compRead.missingTrust.length === 0 ? "pass" : compRead.trustSignals.length >= 2 ? "warn" : "fail",
        impact: "high",
        value: `${compRead.trustSignals.length} found`,
        detail: compRead.trustSignals.length ? `Present: ${compRead.trustSignals.join(", ")}.` : "Few verifiable trust markers (case studies, named reviews, client proof) found.",
        fix: compRead.missingTrust.length ? `Add ${compRead.missingTrust.join(", ")}.` : undefined,
      },
      {
        id: "objection-coverage",
        title: "Answers key buyer objections",
        status: compRead.objectionGaps.length <= 1 ? "pass" : "warn",
        impact: "medium",
        detail: compRead.objectionGaps.length ? `Unanswered doubts: ${compRead.objectionGaps.join("; ")}.` : "Common buyer objections are addressed directly.",
        fix: compRead.objectionGaps.length ? "Add a transparent FAQ / 'How it works' / comparison block answering these doubts directly." : undefined,
      },
    ]);
  }

  const finalWeights: Record<string, number> = { identity: 20, message: 25, trust: compRead ? 20 : 0, social: social ? 25 : 0, consistency: social ? 10 : 10 };
  const finalCounted = sections.filter((s) => finalWeights[s.id]);
  const finalScore = Math.round(finalCounted.reduce((s, x) => s + x.score * finalWeights[x.id], 0) / finalCounted.reduce((s, x) => s + finalWeights[x.id], 0));

  const { summary, fixes } = await summarise(`${name} (${host}${social ? `, @${social.username}` : ""})`, finalScore, sections, "a senior brand strategist");

  const strategy = await askJson(strategySchema,
    `You are a senior brand and content strategist. Build a practical plan for ${name}.
What the site promises: ${reading.promise}. Audience: ${reading.audience}. Tone: ${reading.tone}.
Strengths: ${reading.strengths.join("; ")}. Gaps: ${reading.gaps.join("; ")}.
Proof on the site: ${proof.slice(0, 5).map((p) => p.context).join(" / ") || "none"}.
${social ? `Instagram @${social.username}: ${social.followers} followers, ${social.perWeek} posts a week, ${social.engagement}% engagement, mix ${social.mix.map((m) => `${m.type} ${m.share}%`).join(", ")}. Best posts: ${social.top.slice(0, 3).map((p) => `"${p.caption.slice(0, 80)}" (${p.likes} likes)`).join("; ")}. Themes: ${(reading.themes ?? []).join(", ")}.` : "No Instagram data."}
Biggest problems: ${fixes.slice(0, 4).map((f) => f.title).join("; ")}.

Return JSON exactly like:
{"positioning": "one sentence: for whom, what, and why them", "pillars": [{"name": "...", "why": "...", "ideas": ["post idea", "post idea", "post idea"]}], "thirtyDays": [{"week": "Week 1", "focus": "...", "actions": ["...", "..."]}], "quickWins": ["...", "..."]}
3 pillars, 4 weeks, 4 quick wins. Specific to this business; no generic advice; no invented numbers.`, { job: "think", maxTokens: 2200, temperature: 0.5 }).catch(() => null);

  return {
    kind: "brand",
    url: home.page.url,
    host,
    instagram: social?.username ?? opts.instagram?.handle,
    checkedAt: new Date().toISOString(),
    score: finalScore,
    summary,
    sections,
    topFixes: fixes,
    identity,
    reading,
    social,
    socialNote: ig.error || undefined,
    strategy: strategy && (strategy.pillars.length || strategy.quickWins.length) ? strategy : null,
    competitive: compRead ?? undefined,
  };
}
