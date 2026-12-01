import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import dns from "node:dns/promises";

// The sending service used for verified domains (Resend). Customers only ever add DNS records.

export interface DnsRecord { type: string; name: string; value: string; priority?: number; what: string; ok?: boolean }

export class ServiceError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export const serviceReady = () => !!process.env.RESEND_API_KEY;
export const replyDomain = () => (process.env.RESEND_WEBHOOK_SECRET && process.env.MAIL_REPLY_DOMAIN ? process.env.MAIL_REPLY_DOMAIN : null);

export async function service<T>(path: string, init: { method?: string; body?: unknown; key?: string } = {}): Promise<T> {
  if (!serviceReady()) throw new Error("Domain sending is not set up yet. Add RESEND_API_KEY.");
  const res = await fetch(`https://api.resend.com${path}`, {
    method: init.method ?? "GET", signal: AbortSignal.timeout(20_000),
    headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, "content-type": "application/json", ...(init.key ? { "idempotency-key": init.key } : {}) },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  const json = (await res.json().catch(() => ({}))) as T & { message?: string };
  if (!res.ok) throw new ServiceError(res.status, json.message ?? `The sending service answered ${res.status}`);
  return json;
}

interface ServiceDomain { id: string; name: string; status: string; records?: { record: string; name: string; type: string; value: string; priority?: number; status?: string }[] }
const WHAT: Record<string, string> = { SPF: "Allows us to send for you", DKIM: "Signs each message as you", DMARC: "Protects you from fakes" };

export async function addServiceDomain(domain: string) {
  let d: ServiceDomain;
  try {
    d = await service<ServiceDomain>("/domains", { method: "POST", body: { name: domain, region: process.env.RESEND_REGION ?? "ap-northeast-1" } });
  } catch (error) {
    if (!(error instanceof ServiceError) || ![403, 409, 422].includes(error.status)) throw error;
    // Already on our account from an earlier try. Reusing it is safe because ownership is proved by our own record.
    const found = (await service<{ data: ServiceDomain[] }>("/domains?limit=100")).data.find((x) => x.name === domain);
    if (!found) throw error;
    d = await service<ServiceDomain>(`/domains/${found.id}`);
  }
  return { id: d.id, records: (d.records ?? []).map((r): DnsRecord => ({ type: r.type, name: r.name, value: r.value, priority: r.priority, what: WHAT[r.record] ?? r.record })) };
}

/** The records the service has not seen yet. Empty means the domain is ready. */
export async function waitingRecords(id: string): Promise<string[]> {
  const d = await service<ServiceDomain>(`/domains/${id}`);
  if (d.status === "verified") return [];
  // A check already under way is left to finish.
  if (!["pending", "partially_verified"].includes(d.status)) await service(`/domains/${id}/verify`, { method: "POST" }).catch(() => {});
  const waiting = (d.records ?? []).filter((r) => r.status !== "verified").map((r) => `${r.type} ${r.name}`);
  return waiting.length ? waiting : ["the domain itself"];
}

const resolver = new dns.Resolver({ timeout: 4000, tries: 2 });

/** Proof that this workspace, and not just someone who knows the name, controls the domain. */
export async function ownsDomain(domain: string, token: string) {
  try {
    return (await resolver.resolveTxt(`_untapd.${domain}`)).some((parts) => parts.join("") === `untapd=${token}`);
  } catch {
    return false;
  }
}

/** Where its DNS is managed, so we can send people straight to the right screen. */
export async function dnsHost(domain: string): Promise<{ name: string; url: string } | null> {
  const ns = (await resolver.resolveNs(domain).catch(() => [] as string[])).join(" ").toLowerCase();
  if (/domaincontrol\.com/.test(ns)) return { name: "GoDaddy", url: `https://dcc.godaddy.com/control/portfolio/${domain}/settings?tab=dns` };
  if (/dns-parking\.com|hostinger/.test(ns)) return { name: "Hostinger", url: `https://hpanel.hostinger.com/domain/${domain}/dns` };
  if (/cloudflare/.test(ns)) return { name: "Cloudflare", url: `https://dash.cloudflare.com/?to=/:account/${domain}/dns` };
  if (/registrar-servers/.test(ns)) return { name: "Namecheap", url: `https://ap.www.namecheap.com/Domains/DomainControlPanel/${domain}/advancedns` };
  return null;
}

/** Checks that a webhook really came from the sending service, and is recent. */
export function webhookIsReal(headers: Headers, body: string) {
  const secret = process.env.RESEND_WEBHOOK_SECRET?.replace(/^whsec_/, "");
  const id = headers.get("svix-id"), at = headers.get("svix-timestamp"), given = headers.get("svix-signature");
  if (!secret || !id || !at || !given || !(Math.abs(Date.now() / 1000 - Number(at)) < 300)) return false;
  const want = createHmac("sha256", Buffer.from(secret, "base64")).update(`${id}.${at}.${body}`).digest();
  return given.split(" ").some((part) => {
    const [version, value] = part.split(",");
    const got = Buffer.from(value ?? "", "base64");
    return version === "v1" && got.length === want.length && timingSafeEqual(got, want);
  });
}
