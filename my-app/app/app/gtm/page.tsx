import Link from "next/link";
import { ActButton, ActForm, Reveal } from "@/components/app/act";
import { PageHead, Section } from "@/components/app/kit";
import { deployGtmInitiative, deployGtmPhase, deployHeroCampaign, generateGtmPlan } from "@/lib/actions";
import { getWorkspace } from "@/lib/auth";
import { buildBrandBrain } from "@/lib/brand-brain";
import {
  ARCHETYPE_LABEL,
  GTM_MOTIONS,
  GTM_MOTION_LABEL,
  type GtmMotion,
  type GtmPlan,
} from "@/lib/types";
import { cn } from "@/lib/utils";

export const maxDuration = 120;

const DELIVERABLE_LABEL: Record<string, string> = {
  task: "Workspace Task",
  campaign: "Campaign + Ads + Posts",
  lead_form: "Lead Form + Tracked Link",
  mail_sequence: "Email Sequence Draft",
  content_sprint: "Social Post Sprint",
};

function defaultMotion(archetype: string): GtmMotion {
  if (archetype === "D2C_BRAND") return "D2C_GROWTH";
  if (archetype === "LOCAL_MULTI_BRANCH") return "LOCAL_EXPANSION";
  if (archetype === "MARKETPLACE_COMMUNITY") return "COMMUNITY_EVENT_LAUNCH";
  return "INBOUND_PIPELINE";
}

function GtmBuilderForm({
  motion,
  objective,
  budget,
  submitLabel,
}: {
  motion: GtmMotion;
  objective: string;
  budget: string;
  submitLabel: string;
}) {
  return (
    <ActForm action={generateGtmPlan} submit={submitLabel} busy="Designing Untapd-grade GTM (30–40s)…" className="max-w-3xl">
      <div className="grid gap-4 sm:grid-cols-2">
        <label>
          <span className="label">GTM Motion</span>
          <select name="motion" defaultValue={motion} className="field">
            {GTM_MOTIONS.map((m) => (
              <option key={m} value={m}>{GTM_MOTION_LABEL[m]}</option>
            ))}
          </select>
        </label>
        <label>
          <span className="label">Horizon</span>
          <select name="horizonDays" defaultValue="90" className="field">
            <option value="30">30-day sprint</option>
            <option value="60">60-day launch</option>
            <option value="90">90-day GTM roadmap</option>
          </select>
        </label>
      </div>
      <label className="block">
        <span className="label">Exact business objective for this window</span>
        <textarea name="objective" required defaultValue={objective} rows={2} className="field" placeholder="e.g. Win 25 qualified demos, fill 36 startup pitch slots, or hit 500 D2C orders" />
      </label>
      <label className="block">
        <span className="label">Budget &amp; team constraints <span className="quiet font-normal">(optional)</span></span>
        <input name="budgetNote" defaultValue={budget} className="field" placeholder="e.g. ₹75,000/month ad budget + founder + 1 content person" />
      </label>
    </ActForm>
  );
}

export default async function GtmPage() {
  const w = await getWorkspace();
  const brain = await buildBrandBrain(w.id);
  const gtm: GtmPlan | null = brain.gtm;
  const fallbackMotion = defaultMotion(brain.profile.archetype);
  const fallbackObjective = brain.strategy?.diagnosis.strategicBet
    ? `${brain.strategy.diagnosis.strategicBet}`
    : brain.answers?.goal
      ? `${brain.answers.goal}${w.goalTarget ? ` (${w.goalTarget} in 90 days)` : ""}`
      : `Build predictable demand for ${brain.name}`;
  const knownTicket = brain.profile.ticketSize && !/not specified|not stated/i.test(brain.profile.ticketSize)
    ? ` (${brain.profile.ticketSize})`
    : "";
  const knownBudget = brain.profile.monthlyBudget && !/not specified|not set/i.test(brain.profile.monthlyBudget)
    ? brain.profile.monthlyBudget
    : "";

  return (
    <div className="space-y-12">
      <PageHead
        title="Go-To-Market (GTM)"
        action={
          <div className="flex flex-wrap gap-2">
            <Link href="/app/strategy" className="btn btn-line">Brand Strategy</Link>
            {brain.strategy && <a href="/app/strategy/pdf" className="btn btn-line">Download Strategy + GTM PDF</a>}
          </div>
        }
      >
        Strategic approaches, reverse-engineered funnel math, offer ladder, named hero campaigns, and a phased GTM roadmap tailored to {ARCHETYPE_LABEL[brain.profile.archetype]}{knownTicket}.
      </PageHead>

      {!gtm ? (
        <Section title="Design your tailored GTM blueprint">
          <p className="quiet mb-6 max-w-2xl leading-relaxed">
            Built from your Brand Brain: commercial model, ticket size, latest audit leaks, competitor gaps, and Brand Strategy.
          </p>
          <GtmBuilderForm
            motion={fallbackMotion}
            objective={fallbackObjective}
            budget={knownBudget}
            submitLabel="Build GTM Plan"
          />
        </Section>
      ) : (
        <>
          <div className="sheet p-6 sm:p-8">
            <div className="flex flex-wrap items-start justify-between gap-6">
              <div className="max-w-3xl">
                <p className="quiet text-sm uppercase tracking-wide">{GTM_MOTION_LABEL[gtm.motion]} · {gtm.horizonDays} days</p>
                <h2 className="mt-2 font-display text-[clamp(1.5rem,2.6vw,2.25rem)] font-medium leading-tight tracking-[-0.03em]">
                  {gtm.objective}
                </h2>
                <p className="mt-3 text-lg"><span className="quiet">North-star target:</span> <span className="font-medium text-brand">{gtm.targetMetric}</span></p>
                {gtm.recommendedSpine && <p className="quiet mt-3 leading-relaxed">{gtm.recommendedSpine}</p>}
              </div>
              <Reveal label="Rebuild GTM for a new goal">
                <GtmBuilderForm
                  motion={gtm.motion}
                  objective={gtm.objective}
                  budget={knownBudget}
                  submitLabel="Regenerate GTM Plan"
                />
              </Reveal>
            </div>
          </div>

          {gtm.strategicOptions && gtm.strategicOptions.length > 0 && (
            <Section title="Three strategic approaches compared">
              <div className="grid gap-6 lg:grid-cols-3">
                {gtm.strategicOptions.map((opt, i) => (
                  <div
                    key={i}
                    className={cn(
                      "p-6 rounded-[4px] border",
                      opt.chosen ? "border-brand bg-brand/[0.04]" : "border-ink/15 bg-white",
                    )}
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="font-display text-xl font-medium">{opt.name}</p>
                      {opt.chosen && <span className="text-xs font-medium uppercase tracking-wide text-brand">Chosen spine</span>}
                    </div>
                    <p className="mt-2 leading-relaxed">{opt.thesis}</p>
                    <dl className="mt-4 space-y-2 border-t border-ink/10 pt-3 text-sm">
                      <div><dt className="quiet text-xs uppercase">Strength</dt><dd>{opt.strength}</dd></div>
                      <div><dt className="quiet text-xs uppercase">Trade-off / Risk</dt><dd className="quiet">{opt.risk}</dd></div>
                      <div><dt className="quiet text-xs uppercase">Budget fit</dt><dd className="font-medium">{opt.budgetFit}</dd></div>
                    </dl>
                  </div>
                ))}
              </div>
            </Section>
          )}

          {gtm.workingBackwards && (
            <Section title="Working backwards from the target" aside="Target assumptions to validate in Month 1">
              <p className="mb-6 font-display text-xl font-medium text-brand">{gtm.workingBackwards.formula}</p>
              {gtm.workingBackwards.steps.length > 0 && (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  {gtm.workingBackwards.steps.map((st, i) => (
                    <div key={i} className="sheet p-5">
                      <p className="quiet text-xs uppercase tracking-wide">{st.stage}</p>
                      <p className="num mt-1 font-display text-3xl font-medium">{st.volume}</p>
                      <p className="mt-1 text-sm font-medium text-brand">{st.rate}</p>
                      <p className="quiet mt-2 text-sm">{st.note}</p>
                    </div>
                  ))}
                </div>
              )}
              {gtm.workingBackwards.monthlyTargets.length > 0 && (
                <div className="mt-8 overflow-x-auto">
                  <table className="w-full min-w-[42rem] text-left text-[0.9375rem]">
                    <thead className="quiet"><tr><th className="pb-2 font-normal">Window</th><th className="pb-2 font-normal">Primary job</th><th className="pb-2 font-normal">Milestone target</th><th className="pb-2 font-normal">Gate before scaling</th></tr></thead>
                    <tbody>
                      {gtm.workingBackwards.monthlyTargets.map((m, i) => (
                        <tr key={i} className="border-t border-ink/10 align-top">
                          <td className="py-2.5 pr-4 font-medium">{m.month}</td>
                          <td className="py-2.5 pr-4">{m.focus}</td>
                          <td className="num py-2.5 pr-4 font-medium">{m.target}</td>
                          <td className="quiet py-2.5">{m.gate}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Section>
          )}

          {(gtm.conversionLevers?.length || gtm.offerLadder?.length) ? (
            <div className="grid gap-12 xl:grid-cols-2">
              {gtm.conversionLevers && gtm.conversionLevers.length > 0 && (
                <Section title="Fix these leaks before buying reach">
                  <ul className="space-y-4">
                    {gtm.conversionLevers.map((l, i) => (
                      <li key={i} className="sheet p-5">
                        <div className="flex items-baseline justify-between gap-2">
                          <p className="font-medium text-lg">{l.step}</p>
                          <span className="quiet text-xs uppercase">{l.kpi}</span>
                        </div>
                        <p className="mt-1.5 text-sm text-[#b45309]"><span className="font-medium">Leak:</span> {l.currentLeak}</p>
                        <p className="mt-1.5 text-sm"><span className="font-medium text-[#15803d]">Fix:</span> {l.fix}</p>
                      </li>
                    ))}
                  </ul>
                </Section>
              )}

              {gtm.offerLadder && gtm.offerLadder.length > 0 && (
                <Section title="Offer & SKU ladder by channel">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-[0.9375rem]">
                      <thead className="quiet"><tr><th className="pb-2 font-normal">Tier</th><th className="pb-2 font-normal">Price / Hook</th><th className="pb-2 font-normal">Channel</th><th className="pb-2 font-normal">Job</th></tr></thead>
                      <tbody>
                        {gtm.offerLadder.map((o, i) => (
                          <tr key={i} className="border-t border-ink/10 align-top">
                            <td className="py-3 pr-3 font-medium">{o.tier}</td>
                            <td className="num py-3 pr-3 font-medium text-brand">{o.priceOrHook}</td>
                            <td className="quiet py-3 pr-3">{o.channel}</td>
                            <td className="quiet py-3">{o.job}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Section>
              )}
            </div>
          ) : null}

          <Section title="Target market slices">
            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              {gtm.targetSegments.map((seg, i) => (
                <div key={i} className="sheet p-5">
                  <p className="quiet text-xs uppercase tracking-wide">{seg.priority} segment</p>
                  <p className="mt-1 font-display text-xl font-medium">{seg.segment}</p>
                  <p className="quiet mt-2 text-sm leading-relaxed">{seg.whyNow}</p>
                  <p className="mt-3 border-t border-ink/10 pt-3 text-sm"><span className="font-medium">Opening hook:</span> {seg.hook}</p>
                </div>
              ))}
            </div>
          </Section>

          <Section title="Full-funnel architecture">
            <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-4">
              <div className="border-t-2 border-ink/25 pt-4">
                <p className="quiet text-xs uppercase tracking-wide">1. Top of funnel (Discovery)</p>
                <p className="mt-1 font-medium">{gtm.funnel.tofu.goal}</p>
                <ul className="mt-3 space-y-1 text-sm">{gtm.funnel.tofu.offers.map((o) => <li key={o}>→ {o}</li>)}</ul>
                <p className="quiet mt-3 text-xs">Via: {gtm.funnel.tofu.channels.join(", ")}</p>
              </div>
              <div className="border-t-2 border-ink/40 pt-4">
                <p className="quiet text-xs uppercase tracking-wide">2. Middle of funnel (Trust)</p>
                <p className="mt-1 font-medium">{gtm.funnel.mofu.goal}</p>
                <ul className="mt-3 space-y-1 text-sm">{gtm.funnel.mofu.assets.map((a) => <li key={a}>→ {a}</li>)}</ul>
                <p className="quiet mt-3 text-xs">Nurture: {gtm.funnel.mofu.nurtureHook}</p>
              </div>
              <div className="border-t-2 border-brand pt-4">
                <p className="text-brand text-xs font-medium uppercase tracking-wide">3. Bottom of funnel (Convert)</p>
                <p className="mt-1 font-medium">{gtm.funnel.bofu.goal}</p>
                <p className="mt-3 text-sm"><span className="font-medium">Offer:</span> {gtm.funnel.bofu.primaryOffer}</p>
                <p className="mt-1 text-sm"><span className="font-medium">CTA:</span> “{gtm.funnel.bofu.cta}”</p>
                <p className="quiet mt-2 text-xs">SLA: {gtm.funnel.bofu.followUpSla}</p>
              </div>
              <div className="border-t-2 border-[#15803d] pt-4">
                <p className="text-[#15803d] text-xs font-medium uppercase tracking-wide">4. Retention &amp; referrals</p>
                <p className="mt-1 font-medium">{gtm.funnel.retention.goal}</p>
                <p className="quiet mt-3 text-sm leading-relaxed">{gtm.funnel.retention.loop}</p>
              </div>
            </div>
          </Section>

          <Section title="Channel mix & allocation">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[46rem] text-left text-[0.9375rem]">
                <thead className="quiet">
                  <tr>
                    <th className="pb-2 font-normal">Channel</th>
                    <th className="pb-2 font-normal">Role</th>
                    <th className="pb-2 font-normal">Effort / Budget</th>
                    <th className="pb-2 font-normal">Cadence</th>
                    <th className="pb-2 font-normal">Why it fits this brand</th>
                    <th className="pb-2 font-normal">Primary KPI</th>
                  </tr>
                </thead>
                <tbody>
                  {gtm.channels.map((c) => (
                    <tr key={c.channel} className="border-t border-ink/10 align-top">
                      <td className="py-3 pr-4 font-medium">{c.channel}</td>
                      <td className="py-3 pr-4">{c.role}</td>
                      <td className="num py-3 pr-4 font-medium">{c.budgetSharePct}%</td>
                      <td className="quiet py-3 pr-4">{c.rhythm}</td>
                      <td className="quiet py-3 pr-4">{c.whyThisBrand}</td>
                      <td className="py-3">{c.primaryKpi}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>

          {gtm.heroCampaigns && gtm.heroCampaigns.length > 0 && (
            <Section title="Named hero campaigns" aside="1-click compile into Campaigns + Ads + Calendar">
              <div className="grid gap-6 lg:grid-cols-3">
                {gtm.heroCampaigns.map((h) => (
                  <div key={h.id} className="sheet flex flex-col justify-between p-6">
                    <div>
                      <p className="quiet text-xs uppercase tracking-wide">{h.timing} · {h.channels.join(", ")}</p>
                      <h3 className="mt-1 font-display text-2xl font-medium">{h.name}</h3>
                      <p className="mt-2 font-serif text-lg italic text-brand">&ldquo;{h.hookLine}&rdquo;</p>
                      <p className="quiet mt-3 text-[0.9375rem] leading-relaxed">{h.concept}</p>
                    </div>
                    <div className="mt-5 border-t border-ink/10 pt-4">
                      {h.deployedAt ? (
                        <span className="text-sm font-medium text-[#15803d]">✓ Campaign deployed</span>
                      ) : (
                        <ActButton className="btn btn-main" run={deployHeroCampaign.bind(null, h.id)} busy="Building campaign & ads…">
                          Deploy campaign
                        </ActButton>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </Section>
          )}

          {gtm.contentSystem && (
            <Section title="Content series & seasonal calendar" aside={gtm.contentSystem.mixRule}>
              <div className="grid gap-10 lg:grid-cols-2">
                <div>
                  <p className="mb-3 font-medium">Recurring shows (instead of random posts)</p>
                  <ul className="divide-y divide-ink/10 border-t border-ink/10">
                    {gtm.contentSystem.series.map((s, i) => (
                      <li key={i} className="py-3">
                        <p className="font-medium">{s.name} <span className="quiet font-normal">· {s.format}</span></p>
                        <p className="quiet mt-1 text-sm">{s.angle}</p>
                      </li>
                    ))}
                  </ul>
                </div>
                {gtm.contentSystem.seasonalHooks.length > 0 && (
                  <div>
                    <p className="mb-3 font-medium">Seasonal &amp; calendar triggers</p>
                    <ul className="divide-y divide-ink/10 border-t border-ink/10">
                      {gtm.contentSystem.seasonalHooks.map((s, i) => (
                        <li key={i} className="py-3">
                          <p className="font-medium text-brand">{s.window}: <span className="text-ink">{s.hook}</span></p>
                          <p className="quiet mt-1 text-sm">Push: {s.offer}</p>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </Section>
          )}

          <Section title="Phased execution roadmap (Compile to workspace)">
            <div className="space-y-8">
              {gtm.phases.map((p) => {
                const pendingCount = p.initiatives.filter((i) => !i.deployedAt).length;
                return (
                  <div key={p.phase} className="sheet p-6">
                    <div className="flex flex-wrap items-baseline justify-between gap-4 border-b border-ink/10 pb-4">
                      <div>
                        <p className="quiet text-sm">Phase {p.phase} · {p.window}</p>
                        <h3 className="head-2 mt-1">{p.name}</h3>
                        <p className="quiet mt-1 text-[0.9375rem]">{p.goal}</p>
                      </div>
                      {pendingCount > 0 && (
                        <ActButton className="btn btn-main" run={deployGtmPhase.bind(null, p.phase)} busy="Compiling phase…">
                          Deploy Phase {p.phase} ({pendingCount})
                        </ActButton>
                      )}
                    </div>
                    <ul className="mt-4 divide-y divide-ink/10">
                      {p.initiatives.map((init) => (
                        <li key={init.id} className="flex flex-wrap items-center justify-between gap-4 py-3.5">
                          <div className="max-w-2xl">
                            <p className="font-medium leading-snug">{init.title}</p>
                            <p className="quiet mt-1 text-sm">{init.why}</p>
                            <p className="quiet mt-1 text-xs uppercase tracking-wide">{init.area} · {DELIVERABLE_LABEL[init.deliverableType] ?? init.deliverableType}</p>
                          </div>
                          <div>
                            {init.deployedAt ? (
                              <span className="text-sm font-medium text-[#15803d]">✓ Deployed</span>
                            ) : (
                              <ActButton className="btn btn-line" run={deployGtmInitiative.bind(null, init.id)} busy="Deploying…">
                                Deploy
                              </ActButton>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          </Section>

          {gtm.ecosystemPlays.length > 0 && (
            <Section title="Ecosystem, partnerships & cultural plays">
              <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
                {gtm.ecosystemPlays.map((e, i) => (
                  <div key={i} className="border-t border-ink/15 pt-4">
                    <p className="quiet text-xs uppercase tracking-wide">{e.category}</p>
                    <p className="mt-1 font-medium text-lg">{e.play}</p>
                    <p className="quiet mt-2 text-sm leading-relaxed">{e.whyFit}</p>
                    <p className="mt-3 text-sm"><span className="font-medium">First step:</span> {e.firstStep}</p>
                  </div>
                ))}
              </div>
            </Section>
          )}

          {gtm.claimsGuardrails && gtm.claimsGuardrails.length > 0 && (
            <Section title="Claims & proof guardrails">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[42rem] text-left text-[0.9375rem]">
                  <thead className="quiet"><tr><th className="pb-2 font-normal">Current claim / inconsistency</th><th className="pb-2 font-normal">Why it hurts trust</th><th className="pb-2 font-normal">Approved wording</th></tr></thead>
                  <tbody>
                    {gtm.claimsGuardrails.map((c, i) => (
                      <tr key={i} className="border-t border-ink/10 align-top">
                        <td className="py-3 pr-4 font-medium">{c.claimOrIssue}</td>
                        <td className="quiet py-3 pr-4">{c.risk}</td>
                        <td className="py-3 text-[#15803d]">{c.approvedWording}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Section>
          )}

          {gtm.risksAndContingencies && (
            <Section title="If we fall behind & day-one risks">
              <div className="grid gap-10 lg:grid-cols-2">
                {gtm.risksAndContingencies.ifBehind.length > 0 && (
                  <div>
                    <p className="mb-3 font-medium">Contingency triggers (before spending more)</p>
                    <ul className="divide-y divide-ink/10 border-t border-ink/10">
                      {gtm.risksAndContingencies.ifBehind.map((b, i) => (
                        <li key={i} className="py-3">
                          <p className="font-medium text-[#b91c1c]">{b.trigger}</p>
                          <p className="mt-1 text-sm">{b.firstAction}</p>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                <div>
                  <p className="mb-3 font-medium">Operational risks &amp; dependencies</p>
                  <ul className="divide-y divide-ink/10 border-t border-ink/10">
                    {gtm.risksAndContingencies.risks.map((r, i) => (
                      <li key={i} className="py-3">
                        <p className="font-medium">{r.risk}</p>
                        <p className="quiet mt-1 text-sm">{r.mitigation}</p>
                      </li>
                    ))}
                  </ul>
                  {gtm.risksAndContingencies.dependencies.length > 0 && (
                    <div className="mt-5 border-t border-ink/10 pt-4">
                      <p className="quiet text-xs uppercase tracking-wide">Dependencies needed from founder / ops</p>
                      <ul className="mt-2 space-y-1 text-sm">{gtm.risksAndContingencies.dependencies.map((d) => <li key={d}>• {d}</li>)}</ul>
                    </div>
                  )}
                </div>
              </div>
            </Section>
          )}
        </>
      )}
    </div>
  );
}
