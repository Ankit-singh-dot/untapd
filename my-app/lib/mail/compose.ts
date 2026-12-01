import "server-only";
import type { Step } from "@/lib/mail/providers";

export interface Person { email: string; name: string | null; data: unknown; token: string }

/** Tags that may be blank: the line simply closes up and the rest of the message goes as written. */
const OPTIONAL = new Set(["opener"]);

/** {{first_name|there}} style tags. Anything missing without a fallback is reported, never sent as a blank. */
export function merge(text: string, person: Person) {
  const data = (person.data ?? {}) as Record<string, string>;
  const values: Record<string, string> = { ...data, email: person.email, name: person.name ?? "", first_name: person.name?.trim().split(/\s+/)[0] ?? "" };
  const missing: string[] = [];
  const out = text.replace(/\{\{\s*([\w ]+?)\s*(?:\|([^}]*))?\}\}/g, (_, raw: string, fallback?: string) => {
    const tag = raw.toLowerCase().replace(/\s+/g, "_");
    const value = values[tag]?.trim() || fallback?.trim();
    if (!value && !OPTIONAL.has(tag)) missing.push(tag);
    return value ?? "";
  });
  return { text: out.replace(/\n{3,}/g, "\n\n"), missing };
}

export const publicUrl = () => {
  const url = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "");
  return url && /^https:\/\//.test(url) && !/localhost|127\.0\.0\.1/.test(url) ? url : null;
};

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const link = (s: string) => escape(s).replace(/https?:\/\/[^\s<]+[^\s<.,)]/g, (u) => `<a href="${u}">${u}</a>`);

interface Sender { email: string; fromName: string; signature: string; address: string }

/** A plain, personal message: text first, with simple HTML that says exactly the same. No pixels and no rewritten links. */
export function compose(step: Pick<Step, "subject" | "body">, person: Person, box: Sender) {
  const subject = merge(step.subject, person);
  const body = merge(step.body, person);
  const base = publicUrl();
  const leave = base ? `${base}/u/${person.token}` : null;
  const address = box.address.trim().replace(/\s*\n\s*/g, ", ");
  const way = leave ? `Not for you? Unsubscribe: ${leave}` : "Not for you? Reply with the word stop and you will not hear from us again.";
  const foot = [address, way].filter(Boolean);
  const main = [body.text.trim(), box.signature.trim()].filter(Boolean).join("\n\n");
  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#111">${main.split(/\n{2,}/).map((p) => `<p style="margin:0 0 1em">${link(p).replace(/\n/g, "<br>")}</p>`).join("")}<p style="margin:2em 0 0;font-size:12px;color:#666">${address ? `${escape(address)}<br>` : ""}${leave ? `Not for you? <a href="${leave}" style="color:#666">Unsubscribe</a>` : escape(way)}</p></div>`;
  return {
    subject: subject.text.replace(/[\r\n]+/g, " ").trim(),
    text: `${main}\n\n--\n${foot.join("\n")}`,
    html,
    headers: {
      "List-Unsubscribe": [base ? `<${base}/api/mail/unsubscribe/${person.token}>` : "", `<mailto:${box.email}?subject=stop>`].filter(Boolean).join(", "),
      ...(base ? { "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } : {}),
    },
    missing: [...new Set([...subject.missing, ...body.missing])],
  };
}

export interface MailCheck { level: "stop" | "fix" | "good"; text: string }

const PUSHY = /\b(act now|limited time|100% free|free!!|buy now|click here|order now|earn money|guarantee[d]?|no obligation|risk.free|urgent|winner|congratulations|cash|discount code|lowest price|once in a lifetime)\b/gi;

/** The habits that send mail to Promotions or spam. Fixing them helps; nothing can promise the Primary tab. */
export function checkSteps(steps: Step[], fields: string[]): MailCheck[] {
  const out: MailCheck[] = [];
  const known = new Set([...fields, ...OPTIONAL, "email", "name", "first_name"]);
  steps.forEach((s, i) => {
    const at = steps.length > 1 ? `Email ${i + 1}: ` : "";
    const words = s.body.trim().split(/\s+/).filter(Boolean).length;
    const links = s.body.match(/https?:\/\//g)?.length ?? 0;
    const tags = [...`${s.subject} ${s.body}`.matchAll(/\{\{\s*([\w ]+?)\s*(\|[^}]*)?\}\}/g)];
    for (const f of s.flags ?? []) if (s.body.includes(f) || s.subject.includes(f)) out.push({ level: "fix", text: `${at}we could not find “${f}” on your site or in your words. Change it unless it is true.` });
    if (!s.subject.trim() || words < 5) out.push({ level: "stop", text: `${at}write a subject and a message.` });
    for (const t of tags) {
      const tag = t[1].toLowerCase().replace(/\s+/g, "_");
      if (!known.has(tag)) out.push({ level: "stop", text: `${at}{{${tag}}} is not a column in this list.` });
      else if (!t[2] && tag !== "email" && !OPTIONAL.has(tag)) out.push({ level: "fix", text: `${at}give {{${tag}}} a fallback, like {{${tag}|there}}. People without it will be skipped.` });
    }
    if (/\{\{|\}\}/.test(`${s.subject} ${s.body}`.replace(/\{\{\s*[\w ]+?\s*(?:\|[^}]*)?\}\}/g, ""))) out.push({ level: "stop", text: `${at}a {{tag}} is not closed properly.` });
    if (s.subject.length > 60) out.push({ level: "fix", text: `${at}the subject is ${s.subject.length} characters. Under 45 reads like a person wrote it.` });
    if (/!|\b[A-Z]{4,}\b/.test(s.subject)) out.push({ level: "fix", text: `${at}take the capitals or exclamation mark out of the subject.` });
    if (i === 0 && /^(re|fwd?):/i.test(s.subject.trim())) out.push({ level: "stop", text: `${at}a first message cannot pretend to be a reply. Remove "${s.subject.trim().split(":")[0]}:".` });
    if (links > 1) out.push({ level: "fix", text: `${at}${links} links. One, or a question they can answer by replying, does better.` });
    if (/bit\.ly|tinyurl|t\.co\/|goo\.gl/i.test(s.body)) out.push({ level: "fix", text: `${at}use the full link. Shortened links are a spam sign.` });
    if (words > 220) out.push({ level: "fix", text: `${at}${words} words. Under 150 looks like a personal note.` });
    const pushy = [...new Set(`${s.subject} ${s.body}`.match(PUSHY)?.map((w) => w.toLowerCase()) ?? [])];
    if (pushy.length) out.push({ level: "fix", text: `${at}reword ${pushy.map((w) => `“${w}”`).join(", ")}.` });
    if (!tags.some((t) => /name/.test(t[1]))) out.push({ level: "fix", text: `${at}greet people by name with {{first_name|there}}.` });
    if (!/\?/.test(s.body)) out.push({ level: "fix", text: `${at}end with a question. Replies are the strongest sign that people want your mail.` });
  });
  if (!out.length) out.push({ level: "good", text: "Nothing to fix. It reads like one person writing to another." });
  return out;
}
