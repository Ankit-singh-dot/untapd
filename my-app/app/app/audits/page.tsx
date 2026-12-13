import Link from "next/link";
import { PageHead, Section } from "@/components/app/kit";
import { startBrandAudit, startSeoAudit } from "@/lib/actions";
import { getWorkspace } from "@/lib/auth";
import { scoreWord } from "@/lib/audit/types";
import { prisma } from "@/lib/prisma";
import { getTimeZone, showDay } from "@/lib/time";
import { AuditStart } from "./forms";

// Audits read a whole site, Google's speed test and Instagram, and the actions run on this page.
export const maxDuration = 300;

const KIND = { seo: "SEO audit", brand: "Brand audit" } as Record<string, string>;

export default async function AuditsPage() {
  const w = await getWorkspace();
  const tz = await getTimeZone();
  const [reports, ig] = await Promise.all([
    prisma.report.findMany({ where: { workspaceId: w.id }, orderBy: { createdAt: "desc" }, take: 40, select: { id: true, kind: true, target: true, score: true, createdAt: true } }),
    prisma.integration.findFirst({ where: { workspaceId: w.id, platform: "INSTAGRAM", isConnected: true }, select: { accountName: true } }),
  ]);
  const site = w.websiteUrl ?? "";
  return (
    <div className="space-y-14">
      <PageHead title="Audits">A full check of your website and Instagram, with what to fix first and a plan to grow. Run one on your own brand or on a competitor. Each report can be downloaded as a PDF.</PageHead>
      <div className="grid gap-x-12 gap-y-14 lg:grid-cols-2">
        <Section title="SEO audit">
          <p className="quiet mb-6 leading-relaxed">On-page, meta data, technical and speed, keywords, AI and LLM search, robots.txt and sitemap, and off-page signals. 30 seconds to 2 minutes, mostly waiting on Google&rsquo;s speed test.</p>
          <AuditStart kind="seo" action={startSeoAudit} website={site} />
        </Section>
        <Section title="Brand audit">
          <p className="quiet mb-6 leading-relaxed">Your logo, colours, fonts, pictures and message, your Instagram posting and engagement, how well they match, and a 30-day strategy. About 40 seconds.</p>
          <AuditStart kind="brand" action={startBrandAudit} website={site} instagram={ig?.accountName ?? ""} />
          {!ig && <p className="quiet mt-4 text-[0.9375rem]"><Link href="/app/integrations" className="text-ink underline underline-offset-4">Connect Instagram</Link> to include it.</p>}
        </Section>
      </div>
      {reports.length > 0 && (
        <Section title="Reports" aside={reports.length}>
          <ul>
            {reports.map((r) => (
              <li key={r.id} className="border-t border-ink/10 first:border-t-0">
                <Link href={`/app/audits/${r.id}`} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-4 transition-colors hover:text-brand">
                  <span><span className="font-medium">{r.target}</span><span className="quiet"> · {KIND[r.kind] ?? r.kind}</span></span>
                  <span className="num quiet text-[0.9375rem]"><span className="text-ink">{r.score}</span>/100 · {scoreWord(r.score)} · {showDay(r.createdAt, tz)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}
