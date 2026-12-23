import "server-only";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { askJson, HOUSE_RULES, tidy } from "@/lib/ai";
import type { BrandBrain } from "@/lib/brand-brain";
import {
  GTM_MOTIONS,
  GTM_MOTION_LABEL,
  type BrandStrategy,
  type GtmMotion,
  type GtmPlan,
  type VcmoBrief,
} from "@/lib/types";

const str = z.string().trim().min(1);
const list = (max: number) => z.array(str).transform((a) => a.slice(0, max));
const id = () => randomBytes(4).toString("hex");

const brandStrategySchema = z.object({
  diagnosis: z.object({
    currentReality: str,
    coreConstraint: str,
    strategicBet: str,
  }),
  positioning: z.object({
    category: str,
    forWhom: str,
    need: str,
    uniqueMechanism: str,
    statement: str,
    oldWay: str,
    newWay: str,
  }),
  icps: z.array(z.object({
    name: str,
    roleOrProfile: str,
    pain: str,
    trigger: str,
    desiredOutcome: str,
    whereTheyHangOut: str,
  })).min(1),
  competitiveWedge: z.array(z.object({
    againstWhom: str,
    marketGap: str,
    ourWedge: str,
    proofToLeadWith: str,
  })).min(1),
  messaging: z.object({
    tagline: str,
    pitch10s: str,
    pitch30s: str,
    pillars: z.array(z.object({
      name: str,
      narrative: str,
      proofQuote: z.string().catch(""),
      formats: list(4),
      sampleAngles: list(4),
    })).min(2),
    objections: z.array(z.object({
      objection: str,
      rootFear: str,
      counterMessage: str,
      proof: z.string().catch(""),
    })).min(2),
  }),
  voiceAndVisual: z.object({
    toneTraits: list(4),
    weSoundLike: list(3),
    neverSoundLike: list(3),
    visualDirection: str,
    channelVoice: z.array(z.object({ channel: str, shift: str })).min(2),
  }),
});

export async function writeBrandStrategy(brain: BrandBrain, focusNote?: string): Promise<BrandStrategy> {
  const raw = await askJson(
    brandStrategySchema,
    `You are a Principal Brand Strategist at Untapd building an executive, bespoke Brand Strategy tailored strictly to this company's business model, market, audits, and competitors.
${HOUSE_RULES}

${brain.promptContext}

${focusNote ? `SPECIFIC DIRECTION FROM FOUNDER / STRATEGIST:\n${focusNote}` : ""}

Requirements:
- Ground every claim in the real evidence above (website, proof quotes, live Instagram/Facebook/LinkedIn post data, Meta ads, audits, competitors, branches). Never invent customer names, awards, metrics, or capabilities.
- Whenever SOCIAL AUDIT / LIVE PLATFORM SNAPSHOTS / POST AUTOPSY appear above, explicitly weave what actually worked and what failed on Instagram, Facebook, and LinkedIn into diagnosis, pillars, and channelVoice (citing real figures/post patterns, NOT generic platitudes).
- Make it deeply tailored to their archetype (${brain.profile.archetype}), ticket size (${brain.profile.ticketSize}), and conversion motion (${brain.profile.salesMotion}).
- Avoid agency fluff. Write sharp, concrete commercial positioning a founder would actually put on their homepage and sales deck.
- Provide 2 distinct ICPs, 2–3 competitive wedges (naming saved competitors if present, otherwise category alternatives), 3 messaging pillars with concrete sample angles, 3 buyer objections with counter-messages, and 3 channel voice shifts.

Return exact JSON:
{
  "diagnosis": {"currentReality": "2 sentences", "coreConstraint": "1 sentence on what blocks growth right now", "strategicBet": "1 sentence on what owning this position unlocks"},
  "positioning": {
    "category": "the category frame they should own",
    "forWhom": "specific buyer segment",
    "need": "urgent job-to-be-done",
    "uniqueMechanism": "how they deliver it differently",
    "statement": "For [buyer] who [need], [brand] is the [category] that [differentiation], proven by [real proof]",
    "oldWay": "what competitors/status quo do",
    "newWay": "what this brand does instead"
  },
  "icps": [{"name": "Segment label", "roleOrProfile": "who buys", "pain": "acute problem", "trigger": "what event makes them look now", "desiredOutcome": "what success looks like", "whereTheyHangOut": "specific channels/places"}],
  "competitiveWedge": [{"againstWhom": "Competitor or status quo", "marketGap": "what they ignore or overcomplicate", "ourWedge": "the territory we claim", "proofToLeadWith": "real proof from site/brand"}],
  "messaging": {
    "tagline": "4 to 8 words, memorable, zero hype",
    "pitch10s": "one crisp spoken sentence",
    "pitch30s": "two to three sentences for homepage hero / intro calls",
    "pillars": [{"name": "2-4 words", "narrative": "2 sentences", "proofQuote": "real quote or fact from site", "formats": ["Carousel", "Reel"], "sampleAngles": ["specific post/page hook", "specific hook 2"]}],
    "objections": [{"objection": "exact doubt buyers raise", "rootFear": "underlying risk", "counterMessage": "what to say back plainly", "proof": "evidence from site or process"}]
  },
  "voiceAndVisual": {
    "toneTraits": ["3-4 concrete adjectives"],
    "weSoundLike": ["2-3 short real example sentences in their voice"],
    "neverSoundLike": ["2-3 cliché sentences to ban"],
    "visualDirection": "2 sentences on photography, layout, color usage, and creative feel",
    "channelVoice": [{"channel": "LinkedIn|Instagram|Website|Email", "shift": "how tone adapts here"}]
  }
}`,
    { job: "think", maxTokens: 3800, temperature: 0.45, effort: "medium" },
  );

  return {
    diagnosis: {
      currentReality: tidy(raw.diagnosis.currentReality),
      coreConstraint: tidy(raw.diagnosis.coreConstraint),
      strategicBet: tidy(raw.diagnosis.strategicBet),
    },
    positioning: {
      category: tidy(raw.positioning.category),
      forWhom: tidy(raw.positioning.forWhom),
      need: tidy(raw.positioning.need),
      uniqueMechanism: tidy(raw.positioning.uniqueMechanism),
      statement: tidy(raw.positioning.statement),
      oldWay: tidy(raw.positioning.oldWay),
      newWay: tidy(raw.positioning.newWay),
    },
    icps: raw.icps.slice(0, 3).map((x) => ({
      name: tidy(x.name),
      roleOrProfile: tidy(x.roleOrProfile),
      pain: tidy(x.pain),
      trigger: tidy(x.trigger),
      desiredOutcome: tidy(x.desiredOutcome),
      whereTheyHangOut: tidy(x.whereTheyHangOut),
    })),
    competitiveWedge: raw.competitiveWedge.slice(0, 4).map((x) => ({
      againstWhom: tidy(x.againstWhom),
      marketGap: tidy(x.marketGap),
      ourWedge: tidy(x.ourWedge),
      proofToLeadWith: tidy(x.proofToLeadWith),
    })),
    messaging: {
      tagline: tidy(raw.messaging.tagline),
      pitch10s: tidy(raw.messaging.pitch10s),
      pitch30s: tidy(raw.messaging.pitch30s),
      pillars: raw.messaging.pillars.slice(0, 4).map((p) => ({
        name: tidy(p.name),
        narrative: tidy(p.narrative),
        proofQuote: tidy(p.proofQuote),
        formats: p.formats.map(tidy),
        sampleAngles: p.sampleAngles.map(tidy),
      })),
      objections: raw.messaging.objections.slice(0, 4).map((o) => ({
        objection: tidy(o.objection),
        rootFear: tidy(o.rootFear),
        counterMessage: tidy(o.counterMessage),
        proof: tidy(o.proof),
      })),
    },
    voiceAndVisual: {
      toneTraits: raw.voiceAndVisual.toneTraits.map(tidy),
      weSoundLike: raw.voiceAndVisual.weSoundLike.map(tidy),
      neverSoundLike: raw.voiceAndVisual.neverSoundLike.map(tidy),
      visualDirection: tidy(raw.voiceAndVisual.visualDirection),
      channelVoice: raw.voiceAndVisual.channelVoice.map((c) => ({ channel: tidy(c.channel), shift: tidy(c.shift) })),
    },
    updatedAt: new Date().toISOString(),
  };
}

const gtmSchema = z.object({
  motion: z.enum(GTM_MOTIONS).catch("INBOUND_PIPELINE"),
  objective: str,
  horizonDays: z.coerce.number().min(30).max(180).catch(90),
  targetMetric: str,
  recommendedSpine: z.string().catch(""),
  strategicOptions: z.array(z.object({
    name: str,
    thesis: str,
    strength: str,
    risk: str,
    budgetFit: z.enum(["High", "Medium", "Low"]).catch("Medium"),
    chosen: z.boolean().catch(false),
  })).catch([]),
  workingBackwards: z.object({
    formula: str,
    steps: z.array(z.object({
      stage: str,
      volume: str,
      rate: str,
      note: str,
    })).catch([]),
    monthlyTargets: z.array(z.object({
      month: str,
      focus: str,
      target: str,
      gate: str,
    })).catch([]),
  }).optional(),
  offerLadder: z.array(z.object({
    tier: str,
    priceOrHook: str,
    channel: str,
    job: str,
  })).catch([]),
  conversionLevers: z.array(z.object({
    step: str,
    currentLeak: str,
    fix: str,
    kpi: str,
  })).catch([]),
  targetSegments: z.array(z.object({
    segment: str,
    priority: z.enum(["Primary", "Secondary"]).catch("Primary"),
    whyNow: str,
    hook: str,
  })).min(1),
  funnel: z.object({
    tofu: z.object({ goal: str, offers: list(4), channels: list(4) }),
    mofu: z.object({ goal: str, assets: list(4), nurtureHook: str }),
    bofu: z.object({ goal: str, primaryOffer: str, cta: str, followUpSla: str }),
    retention: z.object({ goal: str, loop: str }),
  }),
  channels: z.array(z.object({
    channel: str,
    role: z.enum(["Create Demand", "Capture Demand", "Convert", "Retain"]).catch("Create Demand"),
    whyThisBrand: str,
    rhythm: str,
    budgetSharePct: z.coerce.number().min(0).max(100).catch(25),
    primaryKpi: str,
  })).min(2),
  heroCampaigns: z.array(z.object({
    name: str,
    hookLine: str,
    concept: str,
    timing: str,
    channels: list(4),
  })).catch([]),
  contentSystem: z.object({
    mixRule: str,
    series: z.array(z.object({ name: str, format: str, angle: str })).catch([]),
    seasonalHooks: z.array(z.object({ window: str, hook: str, offer: str })).catch([]),
  }).optional(),
  phases: z.array(z.object({
    phase: z.coerce.number().min(1).max(3),
    name: str,
    window: str,
    goal: str,
    initiatives: z.array(z.object({
      title: str,
      area: z.string().catch("content"),
      why: str,
      deliverableType: z.enum(["task", "campaign", "lead_form", "mail_sequence", "content_sprint"]).catch("task"),
      minutes: z.coerce.number().catch(45),
    })).min(2),
  })).min(3),
  ecosystemPlays: z.array(z.object({
    play: str,
    category: z.enum(["Partnerships", "Creators", "PR & Community", "In-Film / Cultural"]).catch("Partnerships"),
    whyFit: str,
    firstStep: str,
  })).catch([]),
  claimsGuardrails: z.array(z.object({
    claimOrIssue: str,
    risk: str,
    approvedWording: str,
  })).catch([]),
  risksAndContingencies: z.object({
    risks: z.array(z.object({ risk: str, mitigation: str })).catch([]),
    ifBehind: z.array(z.object({ trigger: str, firstAction: str })).catch([]),
    dependencies: list(6),
  }).optional(),
});

export async function writeGtmPlan(
  brain: BrandBrain,
  opts: { motion: GtmMotion; objective: string; budgetNote?: string; horizonDays?: number },
): Promise<GtmPlan> {
  const horizon = opts.horizonDays ?? 90;
  const raw = await askJson(
    gtmSchema,
    `You are a Principal vCMO at Untapd designing an executive ${horizon}-day Go-To-Market (GTM) blueprint modeled after Untapd's highest-performing client proposals.
${HOUSE_RULES}

${brain.promptContext}

SELECTED GTM MOTION: ${GTM_MOTION_LABEL[opts.motion]} (${opts.motion})
FOUNDER OBJECTIVE: ${opts.objective}
${opts.budgetNote ? `BUDGET / RESOURCE REALITY: ${opts.budgetNote}` : ""}

What makes an Untapd GTM blueprint far stronger than a generic todo list:
1. EVIDENCE-FIRST DIAGNOSIS: Whenever SOCIAL AUDIT, LIVE PLATFORM SNAPSHOTS, POST AUTOPSY, or META PAID ADS appear above, build Conversion Levers, Hero Campaigns, Content Series, and Channel Mix directly from what actually worked or leaked on Instagram, Facebook, LinkedIn, and Paid Ads (e.g. pausing wasted low-CTR ad sets, cloning top post hooks, fixing 0-click channels, aligning inconsistent bio/site claims).
2. STRATEGIC APPROACH COMPARISON: Compare 3 realistic GTM paths (e.g. One Hero Hook vs Multi-Segment Buckets vs Trigger/Moment-Led) with strengths, risks, and budget fit, then pick one Recommended Spine.
2. WORKING BACKWARDS MATH: Reverse-engineer the north-star goal step-by-step (e.g. Paid/Won <- Qualified/Activated <- Signups/Leads <- Reach/Clicks, stating assumed conversion rates clearly as assumptions to verify) + a Month 1 / Month 2 / Month 3 target & stage-gate ladder.
3. OFFER LADDER & CONVERSION LEVERS: Define how entry/trial/core/high-ticket offers map to each channel (protecting margins/trust), and list the 3 biggest funnel leaks to fix BEFORE pouring ad money into top-of-funnel.
4. NAMED HERO CAMPAIGNS & CONTENT SERIES: Create 3 memorable, culturally sharp, brand-specific Hero Campaigns (real campaign names + hook lines, not generic "brand awareness campaign"), a 70/20/10 content mix rule, 3 recurring show formats, and 2–3 timely seasonal/calendar hooks.
5. CLAIMS GUARDRAILS & CONTINGENCY PLAYBOOK: Flag any risky/inconsistent claims vs verified site proof, operational risks + mitigations, and explicit "If metric X falls behind -> do Y first" contingency triggers.
6. DEPLOYABLE PHASES: 3 execution phases (Phase 1 Foundation & Leak Fixes, Phase 2 Distribution & Hero Campaigns, Phase 3 Scale & Retention), each with 3–4 initiatives tagged with deliverableType ("task"|"lead_form"|"campaign"|"mail_sequence"|"content_sprint").

Keep every sentence concise, punchy, and strictly grounded in the brand's real products, proof, geography (${brain.profile.geography}), ticket size (${brain.profile.ticketSize}), and conversion motion (${brain.profile.salesMotion}). Never invent client statistics; label funnel conversion rates clearly as target assumptions.

Return exact JSON:
{
  "motion": "${opts.motion}",
  "objective": "clear measurable objective",
  "horizonDays": ${horizon},
  "targetMetric": "single north-star KPI for the ${horizon} days",
  "recommendedSpine": "2 sentences explaining which strategic path leads and why",
  "strategicOptions": [{"name": "Approach A: ...", "thesis": "1 sentence", "strength": "1 sentence", "risk": "1 sentence", "budgetFit": "High|Medium|Low", "chosen": true}],
  "workingBackwards": {
    "formula": "one-line reverse funnel equation from target down to top-of-funnel",
    "steps": [{"stage": "Stage name", "volume": "target volume", "rate": "assumed % conversion", "note": "what moves it"}],
    "monthlyTargets": [{"month": "Month 1", "focus": "job of this month", "target": "milestone", "gate": "must pass before scaling"}]
  },
  "offerLadder": [{"tier": "Entry / Trial / Core / Premium", "priceOrHook": "price or low-friction hook", "channel": "where it sells", "job": "trial / margin / retention"}],
  "conversionLevers": [{"step": "Funnel step", "currentLeak": "what slows conversion today", "fix": "concrete fix before scaling ads", "kpi": "metric to watch"}],
  "targetSegments": [{"segment": "exact buyer slice", "priority": "Primary|Secondary", "whyNow": "why target them first", "hook": "first message that lands"}],
  "funnel": {
    "tofu": {"goal": "discovery job", "offers": ["hook/asset"], "channels": ["channel"]},
    "mofu": {"goal": "trust job", "assets": ["case study / comparison / guide"], "nurtureHook": "how leads stay warm"},
    "bofu": {"goal": "conversion job", "primaryOffer": "exact low-friction offer", "cta": "exact CTA button wording", "followUpSla": "speed & channel to follow up"},
    "retention": {"goal": "repeat/referral job", "loop": "post-win referral or review loop"}
  },
  "channels": [{"channel": "Channel name", "role": "Create Demand|Capture Demand|Convert|Retain", "whyThisBrand": "why it fits this brand's ticket & buyer", "rhythm": "weekly cadence", "budgetSharePct": 30, "primaryKpi": "metric to watch"}],
  "heroCampaigns": [{"name": "Memorable campaign name", "hookLine": "short punchy hook", "concept": "2 sentences on format & activation", "timing": "Launch / Always-on / Seasonal", "channels": ["Instagram", "LinkedIn"]}],
  "contentSystem": {
    "mixRule": "e.g. 70% buyer problems / 20% real proof & stories / 10% brand announcements",
    "series": [{"name": "Recurring series name", "format": "Reels / Carousel / Email / Shorts", "angle": "what every episode covers"}],
    "seasonalHooks": [{"window": "Upcoming month or festival/event window", "hook": "timely angle", "offer": "specific push"}]
  },
  "phases": [{"phase": 1, "name": "Phase name", "window": "Days 1-30", "goal": "phase outcome", "initiatives": [{"title": "actionable title", "area": "site|brand|branch|content|leads|email|ads|partners", "why": "one sentence", "deliverableType": "task|campaign|lead_form|mail_sequence|content_sprint", "minutes": 45}]}],
  "ecosystemPlays": [{"play": "concrete partnership/creator/cultural idea", "category": "Partnerships|Creators|PR & Community|In-Film / Cultural", "whyFit": "why it matches their buyers", "firstStep": "immediate next action"}],
  "claimsGuardrails": [{"claimOrIssue": "claim or consistency risk on site/social", "risk": "why a sharp buyer doubts it", "approvedWording": "truthful proof-backed wording"}],
  "risksAndContingencies": {
    "risks": [{"risk": "operational or channel risk", "mitigation": "how we prevent it from day one"}],
    "ifBehind": [{"trigger": "If X drops below plan...", "firstAction": "Do this before spending more"}],
    "dependencies": ["what founder/product/ops must ship before launch"]
  }
}`,
    { job: "think", maxTokens: 5600, temperature: 0.45, effort: "medium" },
  );

  return {
    motion: opts.motion,
    objective: tidy(raw.objective),
    horizonDays: raw.horizonDays,
    targetMetric: tidy(raw.targetMetric),
    recommendedSpine: raw.recommendedSpine ? tidy(raw.recommendedSpine) : undefined,
    strategicOptions: raw.strategicOptions.slice(0, 3).map((o) => ({
      name: tidy(o.name),
      thesis: tidy(o.thesis),
      strength: tidy(o.strength),
      risk: tidy(o.risk),
      budgetFit: o.budgetFit,
      chosen: o.chosen,
    })),
    workingBackwards: raw.workingBackwards
      ? {
          formula: tidy(raw.workingBackwards.formula),
          steps: raw.workingBackwards.steps.slice(0, 5).map((s) => ({
            stage: tidy(s.stage),
            volume: tidy(s.volume),
            rate: tidy(s.rate),
            note: tidy(s.note),
          })),
          monthlyTargets: raw.workingBackwards.monthlyTargets.slice(0, 4).map((m) => ({
            month: tidy(m.month),
            focus: tidy(m.focus),
            target: tidy(m.target),
            gate: tidy(m.gate),
          })),
        }
      : undefined,
    offerLadder: raw.offerLadder.slice(0, 5).map((o) => ({
      tier: tidy(o.tier),
      priceOrHook: tidy(o.priceOrHook),
      channel: tidy(o.channel),
      job: tidy(o.job),
    })),
    conversionLevers: raw.conversionLevers.slice(0, 5).map((l) => ({
      step: tidy(l.step),
      currentLeak: tidy(l.currentLeak),
      fix: tidy(l.fix),
      kpi: tidy(l.kpi),
    })),
    targetSegments: raw.targetSegments.slice(0, 4).map((s) => ({
      segment: tidy(s.segment),
      priority: s.priority,
      whyNow: tidy(s.whyNow),
      hook: tidy(s.hook),
    })),
    funnel: {
      tofu: { goal: tidy(raw.funnel.tofu.goal), offers: raw.funnel.tofu.offers.map(tidy), channels: raw.funnel.tofu.channels.map(tidy) },
      mofu: { goal: tidy(raw.funnel.mofu.goal), assets: raw.funnel.mofu.assets.map(tidy), nurtureHook: tidy(raw.funnel.mofu.nurtureHook) },
      bofu: {
        goal: tidy(raw.funnel.bofu.goal),
        primaryOffer: tidy(raw.funnel.bofu.primaryOffer),
        cta: tidy(raw.funnel.bofu.cta),
        followUpSla: tidy(raw.funnel.bofu.followUpSla),
      },
      retention: { goal: tidy(raw.funnel.retention.goal), loop: tidy(raw.funnel.retention.loop) },
    },
    channels: raw.channels.slice(0, 6).map((c) => ({
      channel: tidy(c.channel),
      role: c.role,
      whyThisBrand: tidy(c.whyThisBrand),
      rhythm: tidy(c.rhythm),
      budgetSharePct: c.budgetSharePct,
      primaryKpi: tidy(c.primaryKpi),
    })),
    heroCampaigns: raw.heroCampaigns.slice(0, 4).map((h) => ({
      id: id(),
      name: tidy(h.name),
      hookLine: tidy(h.hookLine),
      concept: tidy(h.concept),
      timing: tidy(h.timing),
      channels: h.channels.map(tidy),
    })),
    contentSystem: raw.contentSystem
      ? {
          mixRule: tidy(raw.contentSystem.mixRule),
          series: raw.contentSystem.series.slice(0, 5).map((s) => ({
            name: tidy(s.name),
            format: tidy(s.format),
            angle: tidy(s.angle),
          })),
          seasonalHooks: raw.contentSystem.seasonalHooks.slice(0, 4).map((s) => ({
            window: tidy(s.window),
            hook: tidy(s.hook),
            offer: tidy(s.offer),
          })),
        }
      : undefined,
    phases: raw.phases.slice(0, 3).map((p, idx) => ({
      phase: p.phase || idx + 1,
      name: tidy(p.name),
      window: tidy(p.window),
      goal: tidy(p.goal),
      initiatives: p.initiatives.slice(0, 5).map((init) => ({
        id: id(),
        title: tidy(init.title),
        area: init.area,
        why: tidy(init.why),
        deliverableType: init.deliverableType,
        minutes: init.minutes,
      })),
    })),
    ecosystemPlays: raw.ecosystemPlays.slice(0, 4).map((e) => ({
      play: tidy(e.play),
      category: e.category,
      whyFit: tidy(e.whyFit),
      firstStep: tidy(e.firstStep),
    })),
    claimsGuardrails: raw.claimsGuardrails.slice(0, 5).map((c) => ({
      claimOrIssue: tidy(c.claimOrIssue),
      risk: tidy(c.risk),
      approvedWording: tidy(c.approvedWording),
    })),
    risksAndContingencies: raw.risksAndContingencies
      ? {
          risks: raw.risksAndContingencies.risks.slice(0, 5).map((r) => ({ risk: tidy(r.risk), mitigation: tidy(r.mitigation) })),
          ifBehind: raw.risksAndContingencies.ifBehind.slice(0, 5).map((b) => ({ trigger: tidy(b.trigger), firstAction: tidy(b.firstAction) })),
          dependencies: raw.risksAndContingencies.dependencies.map(tidy),
        }
      : undefined,
    updatedAt: new Date().toISOString(),
  };
}

const vcmoSchema = z.object({
  headline: str,
  verdict: str,
  working: list(4),
  leaking: list(4),
  adjustments: z.array(z.object({
    title: str,
    rationale: str,
    area: z.string().catch("content"),
    actionKind: z.enum(["task", "post", "campaign"]).catch("task"),
  })).min(1),
});

export async function writeVcmoBrief(brain: BrandBrain): Promise<VcmoBrief> {
  const p = brain.performance30d;
  const raw = await askJson(
    vcmoSchema,
    `You are this brand's Fractional CMO reviewing the last 30 days of real data and audit health.
${HOUSE_RULES}

${brain.promptContext}

DETAILED 30-DAY SIGNALS:
- Top converting lead sources: ${p.topSources.map((s) => `${s.source}: ${s.leads} leads (${s.won} won)`).join(" | ") || "none yet"}
- Top performing posts: ${p.topPosts.map((x) => `"${x.headline}" (${x.platform} ${x.format}: ${x.views} views, ${x.engagements} engagements)`).join(" | ") || "none measured yet"}

Give an honest, strictly fact-grounded executive review. Never invent numbers; if traffic/posts/leads are still zero, state clearly that baseline tracking/publishing hasn't started yet and prescribe the exact highest-ROI steps to activate it.

Return JSON:
{
  "headline": "short punchy CMO verdict under 12 words",
  "verdict": "2 crisp sentences summarizing current growth state and bottleneck",
  "working": ["up to 3 things working or assets already strong"],
  "leaking": ["up to 3 bottlenecks or leaks costing conversions"],
  "adjustments": [{"title": "concrete move for this week", "rationale": "why based on real data/audits", "area": "content|site|leads|email|ads|brand|branch|partners", "actionKind": "task|post|campaign"}]
}`,
    { job: "think", maxTokens: 1600, temperature: 0.35 },
  );

  return {
    headline: tidy(raw.headline),
    verdict: tidy(raw.verdict),
    working: raw.working.map(tidy),
    leaking: raw.leaking.map(tidy),
    adjustments: raw.adjustments.slice(0, 4).map((a) => ({
      id: id(),
      title: tidy(a.title),
      rationale: tidy(a.rationale),
      area: a.area,
      actionKind: a.actionKind,
    })),
    generatedAt: new Date().toISOString(),
  };
}
