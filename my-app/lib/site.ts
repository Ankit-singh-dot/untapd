import "server-only";
import * as cheerio from "cheerio";
import sharp from "sharp";
import { safeFetch } from "@/lib/safe-fetch";

export interface SitePage {
  url: string;
  path: string;
  title: string;
  description: string;
  h1: string[];
  headings: string[];
  text: string;
  words: number;
  ms: number;
  bytes: number;
  imagesWithoutAlt: number;
  imageCount: number;
  hasViewport: boolean;
  hasCanonical: boolean;
  hasOgImage: boolean;
  hasSchema: boolean;
  noindex: boolean;
  forms: number;
  contactLinks: number;
  status: number;
}

export interface ImageCandidate { url: string; alt: string; page: string; weight: number }
export interface SitePicture { url: string; alt: string; page: string; data: Buffer; width: number; height: number; hash: bigint }
export interface ParsedPage {
  page: SitePage;
  images: ImageCandidate[];
  logos: string[];
  links: string[];
  stylesheets: string[];
  inlineCss: string;
  themeColor?: string;
  socials: string[];
}

export function normaliseUrl(input: string) {
  const trimmed = input.trim();
  const url = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
  if (!url.hostname.includes(".")) throw new Error("That does not look like a web address");
  url.hash = "";
  return url.href;
}

const clean = (s: string) => s.replace(/\s+/g, " ").trim();

function resolve(src: string | undefined, base: string) {
  if (!src || src.startsWith("data:") || src.startsWith("blob:")) return null;
  try {
    const url = new URL(src, base);
    if (url.pathname.endsWith("/_next/image") && url.searchParams.get("url")) return new URL(url.searchParams.get("url")!, base).href;
    return url.protocol.startsWith("http") ? url.href : null;
  } catch {
    return null;
  }
}

function largestFromSrcset(srcset: string | undefined) {
  if (!srcset) return undefined;
  return srcset
    .split(/,\s+/)
    .map((part) => {
      const [src, size] = part.trim().split(/\s+/);
      return { src, size: parseFloat(size ?? "1") || 1 };
    })
    .sort((a, b) => b.size - a.size)[0]?.src;
}

export async function readPage(address: string): Promise<ParsedPage> {
  const res = await safeFetch(address);
  if (res.status >= 400) throw new Error(`The site answered with error ${res.status}`);
  if (!/html/i.test(res.type)) throw new Error("That address is not a web page");
  const $ = cheerio.load(res.body.toString("utf8"));
  const base = resolve($("base").attr("href"), res.url) ?? res.url;
  const path = new URL(res.url).pathname;

  // Headings are often split over lines with tags and no space between the words.
  $("br").replaceWith(" ");
  $("h1 *, h2 *, h3 *").append(" ");

  const images: ImageCandidate[] = [];
  const logos: string[] = [];
  const add = (src: string | undefined, alt = "", weight = 1) => {
    const url = resolve(src, base);
    if (url) images.push({ url, alt: clean(alt).slice(0, 160), page: path, weight });
  };
  const og = $('meta[property="og:image"], meta[name="twitter:image"]').attr("content");
  add(og, "", 2);
  let imageCount = 0;
  let imagesWithoutAlt = 0;
  $("img").each((_, el) => {
    const img = $(el);
    const best =
      largestFromSrcset(img.attr("srcset") ?? img.attr("data-srcset")) ??
      img.attr("data-src") ?? img.attr("data-lazy-src") ?? img.attr("data-original") ?? img.attr("src");
    const source = largestFromSrcset(img.closest("picture").find("source").first().attr("srcset"));
    imageCount++;
    if (!img.attr("alt")?.trim()) imagesWithoutAlt++;
    const tag = `${img.attr("class") ?? ""} ${img.attr("id") ?? ""} ${img.attr("alt") ?? ""} ${best ?? ""}`.toLowerCase();
    const inHeader = img.closest("header, nav, [class*='header' i], [class*='navbar' i]").length > 0;
    if (tag.includes("logo") || (inHeader && logos.length === 0)) {
      const url = resolve(best ?? img.attr("src"), base);
      if (url && inHeader) logos.unshift(url);
      else if (url && tag.includes("logo") && img.closest("footer").length) logos.push(url);
      return; // Client and partner logos are never post material.
    }
    if (img.closest("footer").length) return;
    add(best ?? source, img.attr("alt"), img.closest("main, article, section").length ? 2 : 1);
  });
  $("video[poster]").each((_, el) => add($(el).attr("poster"), "", 1));
  $("[style*='url(']").each((_, el) => {
    const match = /url\(["']?([^"')]+)["']?\)/.exec($(el).attr("style") ?? "");
    add(match?.[1], "", 1);
  });
  for (const rel of ["apple-touch-icon", "apple-touch-icon-precomposed", "icon", "shortcut icon"]) {
    $(`link[rel="${rel}"]`).each((_, el) => {
      const url = resolve($(el).attr("href"), base);
      if (url) logos.push(url);
    });
  }

  const origin = new URL(res.url).host.replace(/^www\./, "");
  const links = new Set<string>();
  const socials = new Set<string>();
  let contactLinks = 0;
  $("a[href]").each((_, el) => {
    const href = $(el).attr("href") ?? "";
    if (/^(mailto|tel):|wa\.me|whatsapp/i.test(href)) contactLinks++;
    const url = resolve(href, base);
    if (!url) return;
    const u = new URL(url);
    if (/(instagram|linkedin|facebook|twitter|x|youtube|tiktok|pinterest)\.com$/.test(u.host.replace(/^www\./, ""))) socials.add(url);
    if (u.host.replace(/^www\./, "") === origin && !/\.(pdf|jpe?g|png|webp|zip|mp4|svg)$/i.test(u.pathname)) {
      u.hash = "";
      u.search = "";
      links.add(u.href);
    }
  });

  const inlineCss = $("style").map((_, el) => $(el).text()).get().join("\n").slice(0, 400_000);
  const stylesheets = $('link[rel="stylesheet"]').map((_, el) => resolve($(el).attr("href"), base)).get().filter((s): s is string => !!s);
  const meta = (name: string) => clean($(`meta[name="${name}"], meta[property="${name}"]`).first().attr("content") ?? "");

  const page: SitePage = {
    url: res.url,
    path,
    title: clean($("title").first().text()),
    description: meta("description") || meta("og:description"),
    h1: $("h1").map((_, el) => clean($(el).text())).get().filter(Boolean),
    headings: $("h1, h2, h3").map((_, el) => clean($(el).text())).get().filter(Boolean).slice(0, 40),
    text: "",
    words: 0,
    ms: res.ms,
    bytes: res.body.length,
    imageCount,
    imagesWithoutAlt,
    hasViewport: $('meta[name="viewport"]').length > 0,
    hasCanonical: $('link[rel="canonical"]').length > 0,
    hasOgImage: !!og,
    hasSchema: $('script[type="application/ld+json"]').length > 0,
    noindex: /noindex/i.test(meta("robots")),
    forms: $("form").length,
    contactLinks,
    status: res.status,
  };
  const themeColor = meta("theme-color") || undefined;

  $("script, style, noscript, svg, iframe, template").remove();
  // Block elements need a space after them or their words run together.
  $("body *").not("b, strong, em, i, u, sup, sub").append(" ");
  const full = clean($("body").text());
  page.words = full ? full.split(" ").length : 0;
  $("nav, footer, header nav, [class*='cookie' i]").remove();
  page.text = clean($("body").text()).slice(0, 9000) || full.slice(0, 9000);

  return { page, images, logos: [...new Set(logos)], links: [...links], stylesheets, inlineCss, themeColor, socials: [...socials] };
}

/** The pages most likely to say what a business does and prove it. */
export function pickPages(links: string[], home: string, count = 4) {
  const order = [/about|story|who-we-are/, /service|product|shop|collection|menu|offer|solution|feature/, /work|case|portfolio|project|customer|success/, /pricing|plans|book/, /testimonial|review|blog|journal|news/, /contact/];
  const homePath = new URL(home).pathname;
  const pool = links.filter((l) => {
    const p = new URL(l).pathname;
    return p !== homePath && p !== "/" && p.split("/").length <= 3 && !/login|signin|sign-in|cart|privacy|terms|policy|account|checkout/i.test(p);
  });
  const picked: string[] = [];
  for (const pattern of order) {
    const match = pool.find((l) => pattern.test(new URL(l).pathname.toLowerCase()) && !picked.includes(l));
    if (match) picked.push(match);
  }
  for (const l of pool) if (picked.length < count && !picked.includes(l)) picked.push(l);
  return picked.slice(0, count);
}

const toHex = (r: number, g: number, b: number) => "#" + [r, g, b].map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0")).join("");

function parseColours(css: string) {
  const found: string[] = [];
  for (const m of css.matchAll(/#([0-9a-f]{6}|[0-9a-f]{3})\b/gi)) {
    const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join("") : m[1];
    found.push("#" + h.toLowerCase());
  }
  for (const m of css.matchAll(/rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})/gi)) found.push(toHex(+m[1], +m[2], +m[3]));
  return found;
}

export function hexToHsl(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  if (!d) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h * 60, s, l };
}

const distance = (a: string, b: string) => Math.hypot(...[1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)));

// WordPress and Bootstrap ship these colours to every site, so they say nothing about the brand.
const STOCK = new Set(["#cf2e2e", "#ff6900", "#fcb900", "#7bdcb5", "#00d084", "#8ed1fc", "#0693e3", "#abb8c3", "#f78da7", "#9b51e0", "#0d6efd", "#007bff", "#dc3545", "#198754", "#28a745", "#ffc107", "#17a2b8", "#0dcaf0", "#6c757d",
  // Share buttons: WhatsApp, Facebook, LinkedIn, X, YouTube, Instagram.
  "#25d366", "#128c7e", "#1877f2", "#3b5998", "#0a66c2", "#0077b5", "#1da1f2", "#ff0000", "#e1306c", "#e4405f"]);

/** Brand colours from CSS, weighted towards named variables and buttons, most characteristic first. */
export function brandColours(css: string, themeColor?: string, logoColours: string[] = []) {
  const score = new Map<string, number>();
  const bump = (hex: string, n: number) => score.set(hex, (score.get(hex) ?? 0) + n);
  const trimmed = css.slice(0, 1_200_000).replace(/--wp--preset[^;}]*/g, "");
  for (const hex of parseColours(trimmed)) bump(hex, 1);
  for (const m of trimmed.matchAll(/--[\w-]*(brand|primary|accent|main|secondary)[\w-]*\s*:\s*([^;}]+)/gi)) for (const hex of parseColours(m[2])) bump(hex, 25);
  for (const m of trimmed.matchAll(/(?:btn|button|cta)[\w-]*[^{}]{0,80}\{([^}]*)\}/gi)) for (const hex of parseColours(m[1])) bump(hex, 6);
  if (themeColor) for (const hex of parseColours(themeColor)) bump(hex, 20);
  for (const hex of logoColours) bump(hex, 30);

  const ranked = [...score].filter(([hex]) => !STOCK.has(hex)).sort((a, b) => b[1] - a[1]);
  const picks: string[] = [];
  const take = (list: [string, number][], max: number) => {
    for (const [hex] of list) {
      if (picks.length >= max) break;
      if (picks.every((p) => distance(p, hex) > 60)) picks.push(hex);
    }
  };
  take(ranked.filter(([hex]) => { const c = hexToHsl(hex); return c.s > 0.25 && c.l > 0.12 && c.l < 0.85; }), 3);
  take(ranked.filter(([hex]) => hexToHsl(hex).l < 0.2), picks.length + 1);
  take(ranked.filter(([hex]) => { const c = hexToHsl(hex); return c.l > 0.9 && c.l < 0.995; }), picks.length + 1);
  return picks.length ? picks : ["#1a1a1a"];
}

const GENERIC = /^(inherit|initial|unset|revert|sans-serif|serif|monospace|system-ui|-apple-system|blinkmacsystemfont|ui-|arial|helvetica|helvetica neue|segoe ui|roboto mono|apple color|segoe|noto color|georgia|times|courier|menlo|monaco|consolas|sfmono|var\(|cursive|fantasy|emoji)/i;
const ICONS = /icon|awesome|swiper|slick|dashicons|material|fallback|elementor|etmodules|revicons|star|woo/i;

export function brandFonts(css: string, stylesheetUrls: string[]) {
  const score = new Map<string, number>();
  const bump = (name: string, n: number) => {
    const cleaned = name.replace(/["']/g, "").replace(/__([A-Za-z0-9_]+?)_[0-9a-f]{6}$/, "$1").replace(/_/g, " ").replace(/\s*!important/, "").trim();
    if (!cleaned || cleaned.length > 40 || GENERIC.test(cleaned) || ICONS.test(cleaned) || /[{}();]/.test(cleaned)) return;
    score.set(cleaned, (score.get(cleaned) ?? 0) + n);
  };
  for (const url of stylesheetUrls) {
    if (!url.includes("fonts.googleapis.com")) continue;
    for (const family of new URL(url).searchParams.getAll("family")) for (const f of family.split("|")) bump(f.split(":")[0], 30);
  }
  for (const m of css.slice(0, 1_200_000).matchAll(/font-family\s*:\s*([^;}]+)/gi)) bump(m[1].split(",")[0], 1);
  return [...score].sort((a, b) => b[1] - a[1]).map(([name]) => name).slice(0, 2);
}

/** Colours that make up most of the logo, ignoring transparent, white and black. */
export async function logoColours(data: Buffer) {
  try {
    const { data: px } = await sharp(data).resize(48, 48, { fit: "inside" }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const bins = new Map<string, number>();
    for (let i = 0; i < px.length; i += 4) {
      if (px[i + 3] < 200) continue;
      const hex = toHex(Math.round(px[i] / 16) * 16, Math.round(px[i + 1] / 16) * 16, Math.round(px[i + 2] / 16) * 16);
      const c = hexToHsl(hex);
      if (c.s < 0.3 || c.l < 0.15 || c.l > 0.85) continue;
      bins.set(hex, (bins.get(hex) ?? 0) + 1);
    }
    return [...bins].sort((a, b) => b[1] - a[1]).slice(0, 1).map(([hex]) => hex);
  } catch {
    return [];
  }
}

async function differenceHash(data: Buffer) {
  const px = await sharp(data).greyscale().resize(9, 8, { fit: "fill" }).raw().toBuffer();
  let hash = BigInt(0);
  for (let y = 0; y < 8; y++)
    for (let x = 0; x < 8; x++) hash = (hash << BigInt(1)) | BigInt(px[y * 9 + x] > px[y * 9 + x + 1] ? 1 : 0);
  return hash;
}

const bitsApart = (a: bigint, b: bigint) => {
  let x = a ^ b, n = 0;
  while (x) { n += Number(x & BigInt(1)); x >>= BigInt(1); }
  return n;
};

/** Turns any upload or download into a web-safe JPEG, or null when it is too small or too plain to post. */
export async function prepareImage(raw: Buffer, strict = true) {
  const image = sharp(raw, { limitInputPixels: 60_000_000, failOn: "error" });
  const meta = await image.metadata();
  const w = meta.width ?? 0, h = meta.height ?? 0;
  if (strict && (meta.format === "svg" || w < 480 || h < 320 || w / h > 3.2 || h / w > 2.4)) return null;
  if (strict && ((await sharp(raw).stats()).entropy < 4.6)) return null; // Flat graphics and icons.
  const { data, info } = await image.rotate().resize(1400, 1400, { fit: "inside", withoutEnlargement: true }).flatten({ background: "#ffffff" }).jpeg({ quality: 82, mozjpeg: true }).toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

export function rankCandidates(all: ImageCandidate[]) {
  const seen = new Map<string, ImageCandidate & { count: number }>();
  for (const c of all) {
    const key = c.url.replace(/[?#].*$/, "").replace(/-\d{2,4}x\d{2,4}(?=\.\w+$)/, "");
    const hit = seen.get(key);
    if (hit) { hit.count++; hit.alt ||= c.alt; hit.weight = Math.max(hit.weight, c.weight); }
    else seen.set(key, { ...c, count: 1 });
  }
  return [...seen.values()]
    .filter((c) => !/logo|icon|sprite|avatar|badge|flag|pixel|spinner|placeholder|\.svg($|\?)|\.gif($|\?)/i.test(c.url))
    .sort((a, b) => b.weight - a.weight);
}

/** Downloads candidates a few at a time and yields each usable, non-duplicate picture as it is ready. */
export async function* collectPictures(candidates: ImageCandidate[], want = 12, attempts = 36): AsyncGenerator<SitePicture> {
  const queue = candidates.slice(0, attempts);
  const kept: SitePicture[] = [];
  const deadline = Date.now() + 30_000;
  while (queue.length && kept.length < want && Date.now() < deadline) {
    const batch = await Promise.all(
      queue.splice(0, 6).map(async (c) => {
        try {
          const res = await safeFetch(c.url, { maxBytes: 9_000_000, timeout: 7000, accept: "image/*" });
          if (res.status !== 200 || !/^image\//i.test(res.type)) return null;
          const ready = await prepareImage(res.body);
          return ready && { ...c, ...ready, hash: await differenceHash(ready.data) };
        } catch {
          return null;
        }
      }),
    );
    for (const p of batch) {
      if (!p || kept.length >= want || kept.some((k) => bitsApart(k.hash, p.hash) <= 8)) continue;
      const picture: SitePicture = { url: p.url, alt: p.alt, page: p.page, data: p.data, width: p.width, height: p.height, hash: p.hash };
      kept.push(picture);
      yield picture;
    }
  }
}

export async function fetchLogo(urls: string[]) {
  for (const url of urls.slice(0, 5)) {
    try {
      const res = await safeFetch(url, { maxBytes: 2_000_000, timeout: 5000, accept: "image/*" });
      if (res.status !== 200) continue;
      const svg = /svg/i.test(res.type) || url.split("?")[0].endsWith(".svg");
      const image = sharp(res.body, svg ? { density: 300 } : {});
      const meta = await image.metadata();
      if (!svg && (meta.width ?? 0) < 32) continue;
      return await image.resize(512, 512, { fit: "inside", withoutEnlargement: !svg }).png().toBuffer();
    } catch {
      continue;
    }
  }
  return null;
}

export async function fetchCss(urls: string[]) {
  const sheets = await Promise.all(
    urls.filter((u) => !u.includes("fonts.googleapis.com")).slice(0, 6).map((u) =>
      safeFetch(u, { maxBytes: 1_500_000, timeout: 5000, accept: "text/css" }).then((r) => r.body.toString("utf8"), () => ""),
    ),
  );
  return sheets.join("\n");
}

/** One numbered sheet of every picture, so a vision model can describe them all in a single call. */
export async function contactSheet(pictures: { data: Buffer }[]) {
  const cols = 4, cell = 240, rows = Math.ceil(pictures.length / cols);
  const tiles = await Promise.all(
    pictures.map(async (p, i) => ({
      input: await sharp(p.data).resize(cell, cell, { fit: "cover" }).composite([{
        input: Buffer.from(`<svg width="54" height="36"><rect width="54" height="36" fill="#fff"/><text x="27" y="27" font-size="26" font-family="Arial" font-weight="700" text-anchor="middle">${i + 1}</text></svg>`),
        left: 0, top: 0,
      }]).png().toBuffer(),
      left: (i % cols) * cell,
      top: Math.floor(i / cols) * cell,
    })),
  );
  return sharp({ create: { width: cols * cell, height: rows * cell, channels: 3, background: "#fff" } }).composite(tiles).jpeg({ quality: 75 }).toBuffer();
}

// ---- Site check ----

export interface Finding { id: string; level: "fix" | "improve" | "good"; title: string; detail: string; fix?: string; pages: string[] }

export function auditPages(pages: SitePage[], extras: { robots: boolean; sitemap: boolean; https: boolean }) {
  const findings: Finding[] = [];
  let lost = 0;
  const check = (id: string, bad: SitePage[], weight: number, level: "fix" | "improve", title: (n: number) => string, detail: string, fix: string, good: string) => {
    if (bad.length) {
      lost += weight * Math.max(0.4, bad.length / pages.length);
      findings.push({ id, level, title: title(bad.length), detail, fix, pages: bad.map((p) => p.path) });
    } else findings.push({ id, level: "good", title: good, detail: "", pages: [] });
  };
  const n = (c: number, s: string) => `${c} ${c === 1 ? "page" : "pages"} ${s}`;
  check("title", pages.filter((p) => p.title.length < 15 || p.title.length > 65), 10, "fix", (c) => n(c, "with a title Google will cut or ignore"), "The title is the blue line people click in search results.", "Write 30 to 60 characters: what you do, then your name.", "Page titles are a good length");
  const titles = pages.map((p) => p.title);
  check("dup-title", pages.filter((p) => titles.filter((t) => t === p.title).length > 1), 6, "improve", (c) => n(c, "sharing the same title"), "Google cannot tell the pages apart.", "Give each page a title about that page.", "Every page has its own title");
  check("description", pages.filter((p) => p.description.length < 50), 10, "fix", (c) => n(c, "without a useful description"), "Without one, Google shows a random sentence under your title.", "Write 120 to 155 characters that say who it is for and what happens next.", "Pages have descriptions");
  check("h1", pages.filter((p) => p.h1.length !== 1), 6, "improve", (c) => n(c, "without exactly one main heading"), "One H1 tells people and search engines what the page is about.", "Keep one H1 and turn the others into H2s.", "Each page has one main heading");
  check("alt", pages.filter((p) => p.imageCount > 0 && p.imagesWithoutAlt / p.imageCount > 0.3), 8, "improve", (c) => n(c, "with pictures that have no description"), "Screen readers skip them and image search cannot find them.", "Add a short alt text to every picture that carries meaning.", "Pictures are described");
  check("thin", pages.filter((p) => p.words < 180), 10, "fix", (c) => n(c, "with very little text in the code"), "If the words only appear after scripts run, some search engines and AI assistants never see them.", "Make sure the main copy is in the page's HTML, and answer real customer questions on it.", "Pages carry enough text");
  check("og", pages.filter((p) => !p.hasOgImage), 6, "improve", (c) => n(c, "without a share picture"), "Links pasted into WhatsApp, LinkedIn or Slack show up blank.", "Add an og:image, 1200 by 630 pixels.", "Shared links show a picture");
  check("schema", pages.filter((p) => !p.hasSchema), 6, "improve", (c) => n(c, "without structured data"), "Structured data is how Google and AI assistants read your name, offer and reviews without guessing.", "Add Organization, Product, Service or FAQ JSON-LD.", "Structured data is present");
  check("viewport", pages.filter((p) => !p.hasViewport), 10, "fix", (c) => n(c, "not set up for phones"), "The page will look tiny on a phone.", "Add the viewport meta tag.", "Pages are set up for phones");
  check("slow", pages.filter((p) => p.ms > 1800), 8, "improve", (c) => n(c, "slow to answer"), "The server took more than 1.8 seconds to send the page.", "Check hosting and caching.", "The server answers quickly");
  check("noindex", pages.filter((p) => p.noindex), 12, "fix", (c) => n(c, "hidden from Google"), "A noindex tag tells search engines to leave the page out.", "Remove noindex if the page should be found.", "No pages are hidden from Google");
  const reachable = pages.some((p) => p.forms > 0 || p.contactLinks > 0);
  check("contact", reachable ? [] : pages.slice(0, 1), 14, "fix", () => "No form, email or phone link found", "A visitor who is ready has nothing to press.", "Add an enquiry form. You can make one under Leads and link to it.", "Visitors can get in touch");
  check("https", extras.https ? [] : pages.slice(0, 1), 12, "fix", () => "The site does not use https", "Browsers mark it as not secure.", "Turn on a certificate with your host.", "The site is secure");
  check("sitemap", extras.sitemap ? [] : pages.slice(0, 1), 4, "improve", () => "No sitemap found", "A sitemap helps search engines find new pages.", "Publish /sitemap.xml and submit it in Search Console.", "A sitemap is published");
  check("robots", extras.robots ? [] : pages.slice(0, 1), 2, "improve", () => "No robots.txt found", "It tells crawlers where your sitemap is.", "Publish /robots.txt.", "robots.txt is published");
  const order = { fix: 0, improve: 1, good: 2 };
  findings.sort((a, b) => order[a.level] - order[b.level]);
  return { score: Math.max(5, Math.round(100 - lost)), findings };
}

export async function auditSite(home: ParsedPage, others: ParsedPage[]) {
  const origin = new URL(home.page.url).origin;
  const exists = (path: string, pattern: RegExp) =>
    safeFetch(origin + path, { maxBytes: 2_000_000, timeout: 5000 }).then((r) => r.status === 200 && pattern.test(r.body.toString("utf8", 0, 2000)), () => false);
  const [robots, sitemap, sitemapIndex] = await Promise.all([exists("/robots.txt", /user-agent|sitemap/i), exists("/sitemap.xml", /<(urlset|sitemapindex)/i), exists("/sitemap_index.xml", /<(urlset|sitemapindex)/i)]);
  return auditPages([home, ...others].map((p) => p.page), { robots, sitemap: sitemap || sitemapIndex, https: home.page.url.startsWith("https") });
}
