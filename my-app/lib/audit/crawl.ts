import "server-only";
import * as cheerio from "cheerio";
import { safeFetch } from "@/lib/safe-fetch";

/** Everything the SEO audit reads from one page. */
export interface SeoPage {
  asked: string;
  url: string;
  path: string;
  status: number;
  ms: number;
  bytes: number;
  redirected: boolean;
  title: string;
  description: string;
  canonical: string;
  robotsMeta: string;
  lang: string;
  viewport: boolean;
  favicon: boolean;
  og: { title: boolean; description: boolean; image: boolean };
  twitterCard: boolean;
  hreflang: number;
  schemaTypes: string[];
  sameAs: string[];
  h1: string[];
  h2: number;
  questions: number;
  words: number;
  text: string;
  images: number;
  imagesNoAlt: number;
  internal: string[];
  external: string[];
  mixed: number;
  forms: number;
  contacts: number;
  socials: string[];
}

const clean = (s: string) => s.replace(/\s+/g, " ").trim();
const SOCIAL = /(^|\.)(instagram|linkedin|facebook|twitter|x|youtube|tiktok|pinterest|threads)\.(com|net)$/;

function collectTypes(node: unknown, out: Set<string>, sameAs: Set<string>) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) return node.forEach((n) => collectTypes(n, out, sameAs));
  const o = node as Record<string, unknown>;
  const t = o["@type"];
  for (const v of Array.isArray(t) ? t : [t]) if (typeof v === "string") out.add(v);
  const s = o.sameAs;
  for (const v of Array.isArray(s) ? s : [s]) if (typeof v === "string") sameAs.add(v);
  for (const v of Object.values(o)) if (v && typeof v === "object") collectTypes(v, out, sameAs);
}

export async function readSeoPage(address: string): Promise<SeoPage> {
  const res = await safeFetch(address, { timeout: 12000 });
  const html = /html/i.test(res.type) ? res.body.toString("utf8") : "";
  const $ = cheerio.load(html);
  const u = new URL(res.url);
  const host = u.host.replace(/^www\./, "");
  const meta = (name: string) => clean($(`meta[name="${name}" i], meta[property="${name}" i]`).first().attr("content") ?? "");

  const types = new Set<string>();
  const sameAs = new Set<string>();
  $('script[type="application/ld+json"]').each((_, el) => {
    try {
      collectTypes(JSON.parse($(el).text()), types, sameAs);
    } catch {
      types.add("(broken JSON-LD)");
    }
  });

  const internal = new Set<string>();
  const external = new Set<string>();
  const socials = new Set<string>();
  let contacts = 0;
  $("a[href]").each((_, el) => {
    const href = $(el).attr("href") ?? "";
    if (/^(mailto|tel):|wa\.me|whatsapp/i.test(href)) contacts++;
    try {
      const link = new URL(href, res.url);
      if (!/^https?:$/.test(link.protocol)) return;
      link.hash = "";
      const h = link.host.replace(/^www\./, "");
      // Profiles only: not share buttons, video embeds or the platforms' own legal pages.
      if (SOCIAL.test(h) && !/\/(t|watch|embed|share|sharer|intent|terms|privacy|legal|policies|help|about)\b|sharer\.php|\/p\/|\/reel\//i.test(link.pathname) && link.pathname.length > 1) socials.add(link.href);
      if (h === host) {
        if (!/\.(pdf|jpe?g|png|webp|gif|zip|mp4|svg)$/i.test(link.pathname)) internal.add(link.href);
      } else external.add(link.href);
    } catch {}
  });

  let images = 0;
  let imagesNoAlt = 0;
  $("img").each((_, el) => {
    images++;
    if ($(el).attr("alt") === undefined) imagesNoAlt++;
  });
  let mixed = 0;
  if (u.protocol === "https:") $("img[src^='http:'], script[src^='http:'], link[href^='http:'][rel='stylesheet'], iframe[src^='http:']").each(() => void mixed++);

  const h1 = $("h1").map((_, el) => clean($(el).text())).get().filter(Boolean);
  const h2 = $("h2").length;
  const questions = $("h2, h3, summary, dt").filter((_, el) => /\?\s*$/.test(clean($(el).text()))).length;
  const forms = $("form").length;

  $("script, style, noscript, svg, iframe, template").remove();
  $("body *").not("b, strong, em, i, u, sup, sub, a, span").append(" ");
  // The menu and footer repeat on every page, so they are left out of what the page says.
  $("nav, header, footer, [role='navigation'], [class*='cookie' i]").remove();
  const text = clean($("main").text()) || clean($("body").text());

  return {
    asked: address,
    url: res.url,
    path: u.pathname,
    status: res.status,
    ms: res.ms,
    bytes: res.body.length,
    redirected: res.url.replace(/\/$/, "") !== address.replace(/\/$/, ""),
    title: clean($("title").first().text()),
    description: meta("description"),
    canonical: $('link[rel="canonical"]').attr("href") ?? "",
    robotsMeta: meta("robots").toLowerCase(),
    lang: $("html").attr("lang") ?? "",
    viewport: $('meta[name="viewport"]').length > 0,
    favicon: $('link[rel~="icon"]').length > 0,
    og: { title: !!meta("og:title"), description: !!meta("og:description"), image: !!meta("og:image") },
    twitterCard: !!meta("twitter:card"),
    hreflang: $('link[rel="alternate"][hreflang]').length,
    schemaTypes: [...types],
    sameAs: [...sameAs],
    h1,
    h2,
    questions,
    words: text ? text.split(" ").length : 0,
    text: text.slice(0, 12000),
    images,
    imagesNoAlt,
    internal: [...internal],
    external: [...external],
    mixed,
    forms,
    contacts,
    socials: [...socials],
  };
}

/** Fetches a list with a few at a time, so a small site is not flooded. */
export async function pool<T, R>(items: T[], size: number, work: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await work(items[i]);
      }
    }),
  );
  return out;
}

/** Status of a link without keeping its body. 0 means it could not be reached at all. */
export async function linkStatus(url: string) {
  try {
    const r = await safeFetch(url, { maxBytes: 64_000, timeout: 8000, accept: "*/*" });
    return r.status;
  } catch (error) {
    // safeFetch stops reading past maxBytes; the page still answered.
    return /too large|maxBytes|bigger/i.test(String(error)) ? 200 : 0;
  }
}

export async function fetchText(url: string, maxBytes = 2_000_000) {
  try {
    const r = await safeFetch(url, { maxBytes, timeout: 8000, accept: "text/plain,application/xml,text/xml,*/*" });
    return { status: r.status, url: r.url, text: r.status === 200 ? r.body.toString("utf8") : "" };
  } catch {
    return { status: 0, url, text: "" };
  }
}

/** The brand is the part of the page title that matches the domain ("Untapd" in "Untapd | Think Beyond." on thinkuntapd.com), not the slogan beside it. */
export function brandName(title: string, host: string) {
  const bare = host.replace(/^www\./, "").split(".")[0].toLowerCase().replace(/-/g, "");
  const parts = title.split(/[|–—:·]| - /).map((s) => s.trim()).filter(Boolean);
  const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  return parts.find((p) => squash(p).length >= 3 && (squash(p).includes(bare) || bare.includes(squash(p)))) ?? parts[0] ?? host.replace(/^www\./, "");
}
