import Link from "next/link";
import { Empty, PageHead, Section } from "@/components/app/kit";
import { getWorkspace } from "@/lib/auth";
import { buildBrandBrain } from "@/lib/brand-brain";
import { ARCHETYPE_LABEL, MOTION_LABEL, STAGE_LABEL } from "@/lib/types";
import { StrategyIntake, StrategyStudio } from "./studio";

export const maxDuration = 120;

export default async function StrategyPage() {
  const w = await getWorkspace();
  const brain = await buildBrandBrain(w.id);

  const signals = [
    { label: "Brand profile", ok: !!w.brandProfile, href: "/app/brand-kit" },
    { label: `Competitors (${brain.competitors.length})`, ok: brain.competitors.length > 0, href: "/app/competitors" },
    { label: "Brand audit", ok: !!brain.latestReports.brand, href: "/app/audits" },
    { label: "Social audit", ok: !!brain.latestReports.social, href: "/app/audits" },
  ];

  const knownTicket = brain.profile.ticketSize && !/not specified|not stated/i.test(brain.profile.ticketSize)
    ? ` (${brain.profile.ticketSize})`
    : "";

  const suggestions = [
    brain.answers?.goal ? `Focus positioning on driving: ${brain.answers.goal}` : "",
    brain.answers?.objection ? `Directly overcome buyer objection: ${brain.answers.objection}` : "",
    brain.latestReports.brand?.data.topFixes[0]?.title
      ? `Close Brand Audit gap: ${brain.latestReports.brand.data.topFixes[0].title}`
      : "",
    brain.brief?.gaps[0]?.title ? `Answer missing site proof: ${brain.brief.gaps[0].title}` : "",
  ].filter(Boolean);

  return (
    <div className="space-y-12">
      <PageHead
        title="Brand Strategy"
        action={
          brain.strategy ? (
            <>
              <a href="/app/strategy/pdf" className="btn btn-main">Download Strategy PDF</a>
              <Link href="/app/gtm" className="btn btn-line">Open 90-day GTM →</Link>
            </>
          ) : undefined
        }
      >
        Tailored positioning, ICP segmentation, messaging pillars, competitive wedges, and objection playbooks built from your site, audits, and competitors.
      </PageHead>

      <div className="flex flex-wrap items-center gap-3 border-y border-ink/15 py-3 text-sm">
        <span className="quiet">Context feeding this strategy:</span>
        <span className="font-medium">{ARCHETYPE_LABEL[brain.profile.archetype]}</span>
        <span className="quiet">· {STAGE_LABEL[brain.profile.stage]} · {MOTION_LABEL[brain.profile.salesMotion]}</span>
        <span className="mx-1 quiet">|</span>
        {signals.map((sig) => (
          <Link key={sig.label} href={sig.href} className="underline underline-offset-4 hover:text-brand">
            {sig.ok ? "✓" : "+"} {sig.label}
          </Link>
        ))}
      </div>

      {brain.strategy ? (
        <StrategyStudio key={brain.strategy.updatedAt} initial={brain.strategy} />
      ) : (
        <Section title="Build your bespoke Brand Strategy">
          <p className="quiet mb-6 max-w-2xl leading-relaxed">
            Synthesizes {brain.name}&rsquo;s website proof, {ARCHETYPE_LABEL[brain.profile.archetype].toLowerCase()} model{knownTicket}, buyer objections, competitor gaps, and saved audits into an actionable Brand Strategy.
          </p>
          <StrategyIntake brandName={brain.name} suggestions={suggestions} />
          {!brain.brief && (
            <Empty>
              Tip: <Link href="/onboarding" className="text-ink underline underline-offset-4">scan your website</Link> or fill out <Link href="/app/brand-kit" className="text-ink underline underline-offset-4">Brand &amp; Profile</Link> first for the sharpest output.
            </Empty>
          )}
        </Section>
      )}
    </div>
  );
}
