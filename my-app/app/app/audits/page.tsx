import Link from "next/link";
import { PageHead, Section } from "@/components/app/kit";
import { startBranchAudit, startBrandAudit, startSeoAudit, startSocialAudit } from "@/lib/actions";
import { getWorkspace } from "@/lib/auth";
import { scoreWord } from "@/lib/audit/types";
import { prisma } from "@/lib/prisma";
import { getTimeZone, showDay } from "@/lib/time";
import type { BrandProfile, ScanSummary } from "@/lib/types";
import { extractSocialHandles } from "@/lib/brand-brain";
import { AuditStart, BranchAuditForm, SocialAuditForm } from "./forms";

export const maxDuration = 300;

const KIND: Record<string, string> = {
  seo: "SEO & AEO audit",
  brand: "Brand audit",
  social: "Social audit",
  branch: "Branch & local audit",
};

export default async function AuditsPage() {
  const w = await getWorkspace();
  const tz = await getTimeZone();
  const [reports, integrations, branchCount] = await Promise.all([
    prisma.report.findMany({ where: { workspaceId: w.id }, orderBy: { createdAt: "desc" }, take: 40, select: { id: true, kind: true, target: true, score: true, createdAt: true } }),
    prisma.integration.findMany({ where: { workspaceId: w.id, isConnected: true }, select: { platform: true, accountName: true } }),
    prisma.branch.count({ where: { workspaceId: w.id } }),
  ]);
  const ig = integrations.find((i) => i.platform === "INSTAGRAM");
  const connectedSocial = integrations
    .filter((i) => ["INSTAGRAM", "FACEBOOK", "LINKEDIN", "YOUTUBE"].includes(i.platform))
    .map((i) => ({ platform: i.platform, accountName: i.accountName ?? "Connected" }));
  const site = w.websiteUrl ?? "";
  const profile = w.brandProfile as unknown as BrandProfile | null;
  const scan = w.scan as unknown as ScanSummary | null;
  const inferred = extractSocialHandles(scan?.socials ?? []);
  const handles = {
    instagram: profile?.socialHandles?.instagram || ig?.accountName || inferred.instagram,
    linkedin: profile?.socialHandles?.linkedin || inferred.linkedin,
    youtube: profile?.socialHandles?.youtube || inferred.youtube,
    twitter: profile?.socialHandles?.twitter || inferred.twitter,
    facebook: profile?.socialHandles?.facebook || inferred.facebook,
  };

  return (
    <div className="space-y-14">
      <PageHead
        title="Audits"
        action={<Link href="/app/brand-kit#branches" className="btn btn-line">Manage branches &amp; handles</Link>}
      >
        Diagnose your Brand, Social channels, Branches, and SEO/AEO before you spend time or budget. Every report turns directly into GTM tasks, copy fixes, and calendar sprints.
      </PageHead>

      <div className="grid gap-x-12 gap-y-14 lg:grid-cols-2">
        <Section title="Brand audit">
          <p className="quiet mb-6 leading-relaxed">Visual identity, message clarity, competitive wedge vs saved competitors, trust proof, buyer objection gaps, and Instagram consistency.</p>
          <AuditStart kind="brand" action={startBrandAudit} website={site} instagram={handles.instagram ?? ""} />
        </Section>

        <Section title="Social audit">
          <p className="quiet mb-6 leading-relaxed">Pulls live Instagram posts &amp; visual grid, Facebook Page &amp; Meta Ads, LinkedIn signals, or uploaded CSV/XLSX exports &amp; screenshots—then outputs a channel scorecard, post autopsy, bio rewrites, and 14-day sprint.</p>
          <SocialAuditForm action={startSocialAudit} handles={handles} connected={connectedSocial} />
        </Section>

        <Section title="Branch & local audit">
          <p className="quiet mb-6 leading-relaxed">Location-by-location check: NAP consistency, LocalBusiness schema, city SEO, booking CTAs, and Google rating/review themes across branches.</p>
          <BranchAuditForm action={startBranchAudit} branchCount={branchCount} website={site} />
        </Section>

        <Section title="SEO & AEO audit">
          <p className="quiet mb-6 leading-relaxed">On-page structure, metadata, Google mobile speed, broken links, keyword gaps, AI crawlers (GPTBot, ClaudeBot, llms.txt), and domain signals.</p>
          <AuditStart kind="seo" action={startSeoAudit} website={site} />
        </Section>
      </div>

      {reports.length > 0 && (
        <Section title="Audit history" aside={reports.length}>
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
