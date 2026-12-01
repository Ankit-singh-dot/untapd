import "server-only";
import dns from "node:dns/promises";
import { provider, providerFromMx } from "@/lib/mail/providers";

export interface HealthItem { id: "mx" | "spf" | "dkim" | "dmarc"; ok: boolean; unsure?: boolean; title: string; detail: string; record?: { type: string; name: string; value: string } }
export interface Health { domain: string; items: HealthItem[]; checkedAt: string; ready: boolean }

const resolver = new dns.Resolver({ timeout: 4000, tries: 2 });
const NONE = new Set(["ENOTFOUND", "ENODATA", "NOTFOUND", "NODATA"]);

/** Null means the answer is unknown, which is different from "there is no record". */
async function lookup<T>(work: Promise<T[]>): Promise<T[] | null> {
  try {
    return await work;
  } catch (error) {
    return NONE.has((error as NodeJS.ErrnoException).code ?? "") ? [] : null;
  }
}
const txt = async (name: string) => (await lookup(resolver.resolveTxt(name)))?.map((parts) => parts.join("")) ?? null;

export const mxHosts = async (domain: string) => {
  const list = await lookup(resolver.resolveMx(domain));
  return list?.sort((a, b) => a.priority - b.priority).map((m) => m.exchange) ?? null;
};
export const detectProvider = async (email: string) => providerFromMx((await mxHosts(email.split("@")[1] ?? "")) ?? []);

const FREE = new Set(["gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "live.com", "msn.com", "yahoo.com", "yahoo.in", "yahoo.co.in", "ymail.com", "me.com", "mac.com", "gmx.com", "zohomail.in", "zohomail.com", "icloud.com", "rediffmail.com", "aol.com", "proton.me", "protonmail.com"]);
export const isFreeMail = (email: string) => FREE.has(email.split("@")[1]?.toLowerCase() ?? "");

export async function checkDomain(email: string, providerId: string): Promise<Health> {
  const domain = email.split("@")[1].toLowerCase();
  const p = provider(providerId);
  const [mx, root, dmarc, keys] = await Promise.all([
    mxHosts(domain), txt(domain), txt(`_dmarc.${domain}`),
    Promise.all([...new Set([...p.selectors, "default", "selector1", "google", "mail", "dkim", "k1", "s1"])].map(async (s) => {
      const name = `${s}._domainkey.${domain}`;
      const [t, c] = await Promise.all([txt(name), lookup(resolver.resolveCname(name))]);
      return t?.some((r) => /(^|;)\s*p=[A-Za-z0-9+/]/.test(r)) || (c?.length ?? 0) > 0 ? s : null;
    })),
  ]);
  const items: HealthItem[] = [];
  items.push(mx === null ? { id: "mx", ok: false, unsure: true, title: "Receiving mail: could not check", detail: "The domain's records did not answer. Check again in a minute." }
    : mx.length ? { id: "mx", ok: true, title: "The domain can receive mail", detail: mx[0] }
    : { id: "mx", ok: false, title: "The domain cannot receive mail", detail: "Replies would be lost. Set up MX records with your email company." });

  const spf = root?.filter((r) => /^v=spf1\b/i.test(r)) ?? [];
  if (root === null) items.push({ id: "spf", ok: false, unsure: true, title: "SPF: could not check", detail: "Check again in a minute." });
  else if (spf.length > 1) items.push({ id: "spf", ok: false, title: "Two SPF records", detail: "Receivers reject both when there is more than one. Join them into a single record." });
  else if (!spf.length) items.push({ id: "spf", ok: false, title: "SPF is missing", detail: "SPF says which servers may send for you.", record: p.spf && p.id !== "zoho" ? { type: "TXT", name: "@", value: `v=spf1 include:${p.spf} ~all` } : undefined });
  else if (p.spf && !spf[0].toLowerCase().includes(p.spf)) items.push({ id: "spf", ok: false, title: `SPF does not mention ${p.label}`, detail: `Keep your record and add include:${p.id === "zoho" ? "zohomail.com" : p.spf} before the last part.` });
  else items.push({ id: "spf", ok: true, title: "SPF is right", detail: spf[0] });

  const selector = keys.find(Boolean);
  items.push(selector ? { id: "dkim", ok: true, title: "DKIM signing key found", detail: `${selector}._domainkey` }
    : { id: "dkim", ok: false, unsure: true, title: "No DKIM key found", detail: `DKIM signs each message so it cannot be faked. Turn it on in your ${p.id === "other" ? "email company's" : p.label} settings. If you already have, its name may be one we do not know: open a test message in Gmail, choose Show original, and look for DKIM: PASS.` });

  const policy = dmarc?.find((r) => /^v=DMARC1\b/i.test(r));
  items.push(dmarc === null ? { id: "dmarc", ok: false, unsure: true, title: "DMARC: could not check", detail: "Check again in a minute." }
    : policy ? { id: "dmarc", ok: true, title: "DMARC is published", detail: policy }
    : { id: "dmarc", ok: false, title: "DMARC is missing", detail: "It tells receivers what to do with fakes, and Google asks for it from regular senders.", record: { type: "TXT", name: "_dmarc", value: `v=DMARC1; p=none; rua=mailto:${email}` } });
  const bad = (id: string) => items.some((i) => i.id === id && !i.ok && !i.unsure);
  return { domain, items, checkedAt: new Date().toISOString(), ready: !bad("mx") && !bad("spf") };
}
