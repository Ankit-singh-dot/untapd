import "server-only";
import Papa from "papaparse";
import { readSheet } from "read-excel-file/node";
import { prisma } from "@/lib/prisma";
import { safeFetch } from "@/lib/safe-fetch";
import { mxHosts } from "@/lib/mail/domain";
import { newToken } from "@/lib/mail/vault";

export const EMAIL = /^[^\s@<>"',;:()[\]\\]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i;
const DISPOSABLE = /^(mailinator|guerrillamail|10minutemail|tempmail|temp-mail|yopmail|trashmail|sharklasers|getnada|throwawaymail|dispostable|maildrop)\./i;
const ROLE = /^(info|sales|support|admin|contact|hello|office|noreply|no-reply|postmaster|abuse|webmaster|marketing|hr|careers|jobs|billing|accounts)@/i;
const MAX_ROWS = 5000;

const tagName = (h: string) => h.toLowerCase().trim().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 30);

export interface Parsed { rows: { email: string; name: string | null; data: Record<string, string> }[]; fields: string[]; invalid: number; duplicates: number; cut: boolean }

/** Finds the email and name columns on its own, so people can hand over whatever sheet they already have. */
export function readTable(table: string[][]): Parsed {
  const rows = table.map((r) => r.map((c) => String(c ?? "").trim())).filter((r) => r.some(Boolean));
  if (!rows.length) throw new Error("That sheet is empty");
  const width = Math.max(...rows.map((r) => r.length));
  const counts = Array.from({ length: width }, (_, i) => rows.slice(0, 300).filter((r) => EMAIL.test(r[i] ?? "")).length);
  const emailAt = counts.indexOf(Math.max(...counts));
  if (!counts[emailAt]) throw new Error("We could not find a column of email addresses in that sheet");
  const hasHeader = !EMAIL.test(rows[0][emailAt] ?? "");
  const headers = hasHeader ? Array.from({ length: width }, (_, i) => tagName(rows[0][i] ?? "")) : [];
  const find = (...names: RegExp[]) => { for (const n of names) { const i = headers.findIndex((h, at) => at !== emailAt && n.test(h)); if (i >= 0) return i; } return -1; };
  const full = find(/^(full_?)?name$/, /^(contact|customer|client|person)(_name)?$/);
  const first = find(/^first(_?name)?$/, /^given/);
  const last = find(/^last(_?name)?$/, /^surname$/);
  const extra = headers.map((h, i) => ({ h, i })).filter(({ h, i }) => h && i !== emailAt && ![full, first, last].includes(i)).slice(0, 12);
  const seen = new Set<string>();
  let invalid = 0, duplicates = 0;
  const out: Parsed["rows"] = [];
  const body = rows.slice(hasHeader ? 1 : 0);
  for (const r of body.slice(0, MAX_ROWS)) {
    const email = (r[emailAt] ?? "").toLowerCase();
    if (!EMAIL.test(email) || email.length > 200) { invalid++; continue; }
    if (seen.has(email)) { duplicates++; continue; }
    seen.add(email);
    const name = (full >= 0 ? r[full] : [first >= 0 ? r[first] : "", last >= 0 ? r[last] : ""].filter(Boolean).join(" ")) || null;
    out.push({ email, name: name?.slice(0, 120) ?? null, data: Object.fromEntries(extra.filter(({ i }) => r[i]).map(({ h, i }) => [h, r[i].slice(0, 300)])) });
  }
  return { rows: out, fields: extra.map(({ h }) => h), invalid, duplicates, cut: body.length > MAX_ROWS };
}

const fromCsv = (text: string) => {
  const parsed = Papa.parse<string[]>(text.replace(/^﻿/, ""), { skipEmptyLines: true });
  return parsed.data;
};

export async function tableFromFile(file: File): Promise<string[][]> {
  if (file.size > 4_000_000) throw new Error("That file is over 4 MB. Split it into smaller sheets.");
  if (/\.xlsx$/i.test(file.name)) {
    const rows = await readSheet(Buffer.from(await file.arrayBuffer())).catch(() => null);
    if (!rows) throw new Error("We could not open that Excel file. Save it as CSV and try again.");
    return rows.map((r) => r.map((c) => (c === null || c === undefined ? "" : String(c))));
  }
  if (/\.(csv|tsv|txt)$/i.test(file.name)) return fromCsv(await file.text());
  throw new Error("Use a CSV or Excel (.xlsx) file");
}

export async function tableFromLink(link: string): Promise<string[][]> {
  let url: URL;
  try {
    url = new URL(link.trim());
  } catch {
    throw new Error("Paste the full link to the sheet");
  }
  const google = /docs\.google\.com$/.test(url.host) ? /\/spreadsheets\/d\/([\w-]{20,})/.exec(url.pathname)?.[1] : null;
  const gid = /[#&?]gid=(\d+)/.exec(link)?.[1];
  const target = google && google !== "e" ? `https://docs.google.com/spreadsheets/d/${google}/export?format=csv${gid ? `&gid=${gid}` : ""}` : url.href;
  const res = await safeFetch(target, { maxBytes: 4_000_000, accept: "text/csv,text/plain" }).catch(() => null);
  if (!res || res.status >= 400 || /html/i.test(res.type)) throw new Error(google ? "Google did not let us read that sheet. In the sheet press Share, set it to Anyone with the link can view, then try again." : "That link is not a Google Sheet or a CSV file we can open.");
  return fromCsv(res.body.toString("utf8"));
}

export interface ImportResult { added: number; known: number; invalid: number; duplicates: number; dead: number; optedOut: number; role: number; cut: boolean; fields: string[] }

export async function importPeople(workspaceId: string, listId: string, parsed: Parsed): Promise<ImportResult> {
  const domains = [...new Set(parsed.rows.map((r) => r.email.split("@")[1]))];
  const dead = new Set<string>();
  // An address on a domain with no mail server always bounces, and bounces are what get a sender blocked.
  for (let i = 0; i < Math.min(domains.length, 1200); i += 40) {
    await Promise.all(domains.slice(i, i + 40).map(async (d) => {
      const hosts = await mxHosts(d);
      if (DISPOSABLE.test(d) || (hosts && (hosts.length === 0 || (hosts.length === 1 && !hosts[0].replace(".", ""))))) dead.add(d);
    }));
  }
  const good = parsed.rows.filter((r) => !dead.has(r.email.split("@")[1]));
  const result: ImportResult = { added: 0, known: 0, invalid: parsed.invalid, duplicates: parsed.duplicates, dead: parsed.rows.length - good.length, optedOut: 0, role: 0, cut: parsed.cut, fields: parsed.fields };
  for (let i = 0; i < good.length; i += 500) {
    const chunk = good.slice(i, i + 500);
    const made = await prisma.contact.createMany({
      data: chunk.map((r) => ({ workspaceId, email: r.email, name: r.name, data: r.data, token: newToken(), note: ROLE.test(r.email) ? "Shared address" : null })),
      skipDuplicates: true,
    });
    result.added += made.count;
    const contacts = await prisma.contact.findMany({ where: { workspaceId, email: { in: chunk.map((r) => r.email) } }, select: { id: true, status: true, note: true, name: true, email: true, data: true } });
    result.optedOut += contacts.filter((c) => c.status !== "ACTIVE").length;
    result.role += contacts.filter((c) => c.note === "Shared address").length;
    await prisma.listContact.createMany({ data: contacts.map((c) => ({ listId, contactId: c.id })), skipDuplicates: true });
    if (made.count < chunk.length) {
      // People already here get any new details, but never a changed status: someone who left stays left.
      const byEmail = new Map(chunk.map((r) => [r.email, r]));
      for (const c of contacts) {
        const r = byEmail.get(c.email)!;
        const data = { ...((c.data ?? {}) as Record<string, string>), ...r.data };
        if ((r.name && r.name !== c.name) || JSON.stringify(data) !== JSON.stringify(c.data ?? {})) await prisma.contact.update({ where: { id: c.id }, data: { name: r.name ?? c.name, data } });
      }
    }
  }
  result.known = good.length - result.added;
  return result;
}

export const leave = async (contactId: string, status: "UNSUBSCRIBED" | "BOUNCED" | "INVALID", note?: string) => {
  await prisma.$transaction([
    prisma.contact.updateMany({ where: { id: contactId, status: "ACTIVE" }, data: { status, ...(note ? { note } : {}) } }),
    prisma.enrollment.updateMany({ where: { contactId, status: "ACTIVE" }, data: { status: "STOPPED" } }),
  ]);
};
