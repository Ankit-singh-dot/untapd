import Link from "next/link";
import { ActButton } from "@/components/app/act";
import { Empty, PageHead, Section } from "@/components/app/kit";
import { runAudit } from "@/lib/actions";
import { getWorkspace } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import type { Finding, SitePage } from "@/lib/site";
import { getTimeZone, showDay } from "@/lib/time";

export default async function SiteCheckPage() {
  const w = await getWorkspace();
  const tz = await getTimeZone();
  const [now, before] = await prisma.siteAudit.findMany({ where: { workspaceId: w.id }, orderBy: { createdAt: "desc" }, take: 2 });
  const check = w.websiteUrl && <ActButton className="btn btn-main" run={runAudit} busy="Checking…">Check again</ActButton>;
  if (!now) return <><PageHead title="Site check" action={check} /><Empty>{w.websiteUrl ? "Not checked yet." : <><Link href="/app/brand-kit" className="text-ink underline underline-offset-4">Add your website</Link> to check it.</>}</Empty></>;
  const findings = now.findings as unknown as Finding[];
  const pages = now.pages as unknown as Omit<SitePage, "text">[];
  const groups = [["fix", "Fix first"], ["improve", "Then improve"]] as const;
  const good = findings.filter((f) => f.level === "good");
  return (
    <div className="space-y-14">
      <PageHead title={`${now.score} out of 100`} action={check}>{pages.length} pages of {w.websiteUrl?.replace(/^https?:\/\/(www\.)?|\/$/g, "")}, checked {showDay(now.createdAt, tz)}.{before && before.score !== now.score && (before.pages as unknown[]).length === pages.length ? ` It was ${before.score} last time.` : ""} Covers what search engines and AI assistants can read. It does not measure ranking.</PageHead>
      {groups.map(([level, title]) => {
        const list = findings.filter((f) => f.level === level);
        return list.length > 0 && (
          <Section key={level} title={title} aside={list.length}>
            <ul>{list.map((f) => <li key={f.id} className="grid gap-x-10 gap-y-2 border-t border-ink/10 py-5 first:border-t-0 first:pt-0 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]"><div><p className="text-lg font-medium leading-snug">{f.title}</p><p className="quiet mt-1 break-words text-[0.9375rem]">{[...new Set(f.pages)].map((p) => (p === "/" ? "Home" : p)).join(", ")}</p></div><div className="leading-relaxed"><p className="quiet">{f.detail}</p><p className="mt-1">{f.fix}</p></div></li>)}</ul>
          </Section>
        );
      })}
      {good.length > 0 && <Section title="Already right"><ul className="grid gap-x-10 sm:grid-cols-2">{good.map((f) => <li key={f.id} className="border-t border-ink/10 py-2.5"><span className="text-[#15803d]" aria-hidden>✓ </span>{f.title}</li>)}</ul></Section>}
      <Section title="Pages">
        <div className="overflow-x-auto"><table className="num w-full min-w-[40rem] text-left text-[0.9375rem]"><thead className="quiet"><tr><th className="pb-2 font-normal">Page</th><th className="pb-2 font-normal">Title</th><th className="pb-2 text-right font-normal">Words</th><th className="pb-2 text-right font-normal">Answered in</th></tr></thead><tbody>{pages.map((p) => <tr key={p.url} className="border-t border-ink/10 align-top"><td className="py-2.5 pr-6 font-medium">{p.path}</td><td className="py-2.5 pr-6">{p.title || "No title"}</td><td className="py-2.5 text-right">{p.words.toLocaleString()}</td><td className="py-2.5 text-right">{(p.ms / 1000).toFixed(1)}s</td></tr>)}</tbody></table></div>
      </Section>
    </div>
  );
}
