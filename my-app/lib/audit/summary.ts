import "server-only";
import { z } from "zod";
import { askJson } from "@/lib/ai";
import { IMPACT_ORDER, type Fix, type Section } from "./types";

/** Models name fields loosely ("phrase", "search", "page"), so answers are read generously and cleaned up. */
export const pick = (o: Record<string, unknown>, ...keys: string[]) => keys.map((k) => o[k]).find((v) => typeof v === "string" && v.trim()) as string | undefined;
export const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!x.trim()) : typeof v === "string" && v.trim() ? [v] : []);

const summarySchema = z.object({
  summary: z.string(),
  fixes: z.array(z.record(z.string(), z.unknown())).transform((list) =>
    list.map((o) => ({
      title: pick(o, "title", "name", "fix") ?? "",
      why: pick(o, "why", "reason") ?? "",
      how: pick(o, "how", "steps", "action", "do") ?? "",
      impact: (["high", "medium", "low"].includes(String(o.impact)) ? o.impact : "medium") as Fix["impact"],
      section: pick(o, "section", "area") ?? "",
    })).filter((f) => f.title && f.how).slice(0, 6),
  ),
});

/**
 * A short verdict and the five changes to make first, written from the failed checks only.
 * If the writer is unavailable, the most important failed checks stand in, so a report is never empty.
 */
export async function summarise(subject: string, score: number, sections: Section[], role: string) {
  const problems = sections
    .flatMap((s) => s.checks.filter((c) => c.status === "fail" || c.status === "warn").map((c) => ({ section: s.title, ...c })))
    .sort((a, b) => IMPACT_ORDER[a.impact] - IMPACT_ORDER[b.impact] || (a.status === "fail" ? -1 : 1));
  const fallback = {
    summary: `${subject} scores ${score}/100.`,
    fixes: problems.slice(0, 5).map((p) => ({ title: p.title, why: p.detail, how: p.fix ?? "", impact: p.impact, section: p.section })) as Fix[],
  };
  if (!problems.length) return { summary: `${subject} scores ${score}/100. Nothing important is missing.`, fixes: [] };
  try {
    const out = await askJson(summarySchema,
      `You are ${role} writing for a busy business owner. Subject: ${subject}. Overall score ${score}/100.
Section scores: ${sections.map((s) => `${s.title} ${s.score}`).join(", ")}.
Problems found (most important first):
${problems.slice(0, 14).map((p) => `- [${p.impact}] ${p.section}: ${p.title}. ${p.detail.slice(0, 160)} Fix: ${(p.fix ?? "").slice(0, 140)}`).join("\n")}

Write "summary": 2 or 3 plain sentences on where things stand and what will move them most. Then "fixes": the 5 changes to make first, in order. Each: a short title, why it matters for winning customers (one sentence), how to do it (one or two concrete sentences), impact, and the section name. Use only the problems above; do not invent numbers. Plain words, no jargon, no hype. Answer in JSON exactly like:
{"summary": "...", "fixes": [{"title": "...", "why": "...", "how": "...", "impact": "high", "section": "..."}]}`, { job: "write", maxTokens: 1500, temperature: 0.3 });
    return { summary: out.summary, fixes: out.fixes.length ? out.fixes : fallback.fixes };
  } catch {
    return fallback;
  }
}
