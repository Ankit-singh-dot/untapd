import "server-only";
import { z } from "zod";
import { askJson, HOUSE_RULES, tidy } from "@/lib/ai";
import type { BrandBrain } from "@/lib/brand-brain";
import type { BrandStrategy } from "@/lib/types";

const str = z.string().trim().min(1);
const list = (max: number) => z.array(str).transform((a) => a.slice(0, max));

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

