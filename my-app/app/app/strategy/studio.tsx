"use client";

import { useState } from "react";
import { Copy, Note, useAct } from "@/components/app/act";
import { Section } from "@/components/app/kit";
import { generateBrandStrategy, saveBrandStrategy } from "@/lib/actions";
import type { BrandStrategy } from "@/lib/types";

export function StrategyIntake({ brandName, suggestions }: { brandName: string; suggestions: string[] }) {
  const [note, setNote] = useState("");
  const { pending, result, act } = useAct();
  return (
    <form
      className="max-w-2xl space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData();
        fd.set("focusNote", note);
        act(() => generateBrandStrategy(fd));
      }}
    >
      {suggestions.length > 0 && (
        <div>
          <p className="quiet mb-2 text-sm">Optional quick priorities from your {brandName} scan &amp; audits (tap to prefill, or leave blank):</p>
          <div className="flex flex-wrap gap-2">
            {suggestions.map((s) => (
              <button
                key={s}
                type="button"
                className="btn btn-line min-h-0 px-3 py-1.5 text-left text-sm whitespace-normal"
                onClick={() => setNote((prev) => (prev ? `${prev}\n${s}` : s))}
              >
                + {s}
              </button>
            ))}
          </div>
        </div>
      )}
      <label className="block">
        <span className="label">Any specific focus or direction? <span className="quiet font-normal">(optional — leave blank to auto-synthesize)</span></span>
        <textarea
          name="focusNote"
          rows={3}
          className="field"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={`Optional: e.g. target segment, pricing shift, or main reason ${brandName} should win`}
        />
      </label>
      <div className="flex flex-wrap items-center gap-4">
        <button className="btn btn-main" disabled={pending}>{pending ? "Synthesizing strategy (20–30s)…" : "Generate Brand Strategy"}</button>
        <Note result={result} />
      </div>
    </form>
  );
}

export function StrategyStudio({ initial }: { initial: BrandStrategy }) {
  const [s, setS] = useState<BrandStrategy>(initial);
  const [editing, setEditing] = useState(false);
  const [focusNote, setFocusNote] = useState("");
  const saveAct = useAct();
  const regenAct = useAct();

  return (
    <div className="space-y-14">
      <div className="sheet p-6 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl">
            <p className="quiet text-sm uppercase tracking-wide">Positioning statement</p>
            {editing ? (
              <textarea
                className="field mt-2 text-lg"
                value={s.positioning.statement}
                onChange={(e) => setS({ ...s, positioning: { ...s.positioning, statement: e.target.value } })}
              />
            ) : (
              <h2 className="mt-2 font-display text-[clamp(1.5rem,2.6vw,2.25rem)] font-medium leading-tight tracking-[-0.03em]">
                {s.positioning.statement}
              </h2>
            )}
            <p className="mt-3 text-lg text-brand font-medium">Tagline: {s.messaging.tagline}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Copy text={`${s.positioning.statement}\n\nTagline: ${s.messaging.tagline}\n10s Pitch: ${s.messaging.pitch10s}`}>Copy brief</Copy>
            <button type="button" className="btn btn-line" onClick={() => setEditing((e) => !e)}>
              {editing ? "Preview mode" : "Edit inline"}
            </button>
            {editing && (
              <button
                type="button"
                className="btn btn-main"
                disabled={saveAct.pending}
                onClick={() => saveAct.act(() => saveBrandStrategy(s), () => setEditing(false))}
              >
                {saveAct.pending ? "Saving…" : "Save edits"}
              </button>
            )}
          </div>
        </div>
        <Note result={saveAct.result} />

        {editing && (
          <div className="mt-6 grid gap-4 border-t border-ink/10 pt-5 sm:grid-cols-2">
            <label><span className="label">Category frame</span><input className="field" value={s.positioning.category} onChange={(e) => setS({ ...s, positioning: { ...s.positioning, category: e.target.value } })} /></label>
            <label><span className="label">Tagline</span><input className="field" value={s.messaging.tagline} onChange={(e) => setS({ ...s, messaging: { ...s.messaging, tagline: e.target.value } })} /></label>
            <label><span className="label">10-second pitch</span><input className="field" value={s.messaging.pitch10s} onChange={(e) => setS({ ...s, messaging: { ...s.messaging, pitch10s: e.target.value } })} /></label>
            <label><span className="label">Unique mechanism</span><input className="field" value={s.positioning.uniqueMechanism} onChange={(e) => setS({ ...s, positioning: { ...s.positioning, uniqueMechanism: e.target.value } })} /></label>
            <label className="sm:col-span-2"><span className="label">30-second pitch</span><textarea className="field" value={s.messaging.pitch30s} onChange={(e) => setS({ ...s, messaging: { ...s.messaging, pitch30s: e.target.value } })} /></label>
          </div>
        )}
      </div>

      <Section title="Strategic diagnosis">
        <div className="grid gap-8 md:grid-cols-3">
          <div className="border-t border-ink/15 pt-3">
            <p className="quiet text-sm">Current reality</p>
            <p className="mt-1.5 leading-relaxed">{s.diagnosis.currentReality}</p>
          </div>
          <div className="border-t border-ink/15 pt-3">
            <p className="quiet text-sm">Core growth constraint</p>
            <p className="mt-1.5 font-medium leading-relaxed">{s.diagnosis.coreConstraint}</p>
          </div>
          <div className="border-t border-ink/15 pt-3">
            <p className="quiet text-sm">Our strategic bet</p>
            <p className="mt-1.5 text-brand font-medium leading-relaxed">{s.diagnosis.strategicBet}</p>
          </div>
        </div>
        <div className="mt-8 grid gap-6 md:grid-cols-2">
          <div className="sheet p-5">
            <p className="quiet text-xs uppercase tracking-wide">Old way (category status quo)</p>
            <p className="mt-2 leading-relaxed">{s.positioning.oldWay}</p>
          </div>
          <div className="border border-brand/30 bg-brand/[0.04] p-5 rounded-[4px]">
            <p className="text-brand text-xs font-medium uppercase tracking-wide">New way (what you own)</p>
            <p className="mt-2 font-medium leading-relaxed">{s.positioning.newWay}</p>
          </div>
        </div>
      </Section>

      <Section title="Ideal Customer Profiles (ICPs)" aside={`${s.icps.length} priority segments`}>
        <div className="grid gap-6 lg:grid-cols-2">
          {s.icps.map((icp, idx) => (
            <div key={idx} className="sheet p-6">
              <p className="font-display text-2xl font-medium">{icp.name}</p>
              <p className="quiet mt-1 text-[0.9375rem]">{icp.roleOrProfile}</p>
              <dl className="mt-5 space-y-3 text-[0.9375rem]">
                <div><dt className="quiet text-xs uppercase">Acute pain</dt><dd className="mt-0.5">{icp.pain}</dd></div>
                <div><dt className="quiet text-xs uppercase">Buying trigger</dt><dd className="mt-0.5">{icp.trigger}</dd></div>
                <div><dt className="quiet text-xs uppercase">Desired outcome</dt><dd className="mt-0.5 font-medium">{icp.desiredOutcome}</dd></div>
                <div><dt className="quiet text-xs uppercase">Where to reach them</dt><dd className="mt-0.5 text-brand">{icp.whereTheyHangOut}</dd></div>
              </dl>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Competitive wedge">
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {s.competitiveWedge.map((w, i) => (
            <div key={i} className="border-t border-ink/15 pt-4">
              <p className="quiet text-sm">Against {w.againstWhom}</p>
              <p className="mt-1 font-medium leading-snug">{w.ourWedge}</p>
              <p className="quiet mt-2 text-sm">Market gap: {w.marketGap}</p>
              <p className="mt-2 text-sm"><span className="font-medium">Proof:</span> {w.proofToLeadWith}</p>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Messaging house & proof pillars">
        <div className="mb-8 grid gap-6 md:grid-cols-2">
          <div className="sheet p-5">
            <div className="flex items-center justify-between"><p className="quiet text-sm">10-second pitch</p><Copy text={s.messaging.pitch10s} className="btn btn-text text-sm">Copy</Copy></div>
            <p className="mt-2 text-lg leading-snug">{s.messaging.pitch10s}</p>
          </div>
          <div className="sheet p-5">
            <div className="flex items-center justify-between"><p className="quiet text-sm">30-second homepage / sales pitch</p><Copy text={s.messaging.pitch30s} className="btn btn-text text-sm">Copy</Copy></div>
            <p className="mt-2 leading-relaxed">{s.messaging.pitch30s}</p>
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-3">
          {s.messaging.pillars.map((p, i) => (
            <div key={i} className="sheet p-6">
              {editing ? (
                <div className="space-y-2">
                  <input className="field font-medium" value={p.name} onChange={(e) => { const pillars = [...s.messaging.pillars]; pillars[i] = { ...p, name: e.target.value }; setS({ ...s, messaging: { ...s.messaging, pillars } }); }} />
                  <textarea className="field text-sm" value={p.narrative} onChange={(e) => { const pillars = [...s.messaging.pillars]; pillars[i] = { ...p, narrative: e.target.value }; setS({ ...s, messaging: { ...s.messaging, pillars } }); }} />
                </div>
              ) : (
                <>
                  <p className="font-display text-xl font-medium">{p.name}</p>
                  <p className="quiet mt-2 text-[0.9375rem] leading-relaxed">{p.narrative}</p>
                </>
              )}
              {p.proofQuote && <p className="mt-3 font-serif text-base italic text-ink/75">&ldquo;{p.proofQuote}&rdquo;</p>}
              <div className="mt-4 border-t border-ink/10 pt-3">
                <p className="quiet text-xs uppercase">Concrete post / page angles</p>
                <ul className="mt-1.5 space-y-1 text-sm">{p.sampleAngles.map((a) => <li key={a}>→ {a}</li>)}</ul>
              </div>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Objection-handling playbook">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[44rem] text-left text-[0.9375rem]">
            <thead className="quiet"><tr><th className="pb-2 font-normal">Buyer objection</th><th className="pb-2 font-normal">Root fear</th><th className="pb-2 font-normal">What to say</th><th className="pb-2 font-normal">Evidence</th></tr></thead>
            <tbody>
              {s.messaging.objections.map((o, i) => (
                <tr key={i} className="border-t border-ink/10 align-top">
                  <td className="py-3 pr-5 font-medium">&ldquo;{o.objection}&rdquo;</td>
                  <td className="quiet py-3 pr-5">{o.rootFear}</td>
                  <td className="py-3 pr-5">{o.counterMessage}</td>
                  <td className="quiet py-3">{o.proof || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section title="Voice & visual guardrails">
        <div className="grid gap-8 md:grid-cols-2 lg:grid-cols-3">
          <div>
            <p className="font-medium">Tone traits</p>
            <div className="mt-2 flex flex-wrap gap-2">{s.voiceAndVisual.toneTraits.map((t) => <span key={t} className="border border-ink/15 px-3 py-1 text-sm">{t}</span>)}</div>
            <p className="mt-5 font-medium">Visual direction</p>
            <p className="quiet mt-1 text-[0.9375rem] leading-relaxed">{s.voiceAndVisual.visualDirection}</p>
          </div>
          <div>
            <p className="font-medium text-[#15803d]">We sound like</p>
            <ul className="mt-2 space-y-2 text-[0.9375rem]">{s.voiceAndVisual.weSoundLike.map((x) => <li key={x} className="border-l-2 border-[#15803d] pl-3">&ldquo;{x}&rdquo;</li>)}</ul>
            <p className="mt-5 font-medium text-[#b91c1c]">Never sound like</p>
            <ul className="mt-2 space-y-2 text-[0.9375rem]">{s.voiceAndVisual.neverSoundLike.map((x) => <li key={x} className="quiet border-l-2 border-[#b91c1c]/50 pl-3">&ldquo;{x}&rdquo;</li>)}</ul>
          </div>
          <div>
            <p className="font-medium">Channel voice shifts</p>
            <ul className="mt-2 space-y-3 text-[0.9375rem]">{s.voiceAndVisual.channelVoice.map((c) => <li key={c.channel} className="border-t border-ink/10 pt-2 first:border-t-0 first:pt-0"><span className="font-medium">{c.channel}:</span> <span className="quiet">{c.shift}</span></li>)}</ul>
          </div>
        </div>
      </Section>

      <Section title="Refine strategy with direction">
        <form
          className="max-w-3xl space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData();
            fd.set("focusNote", focusNote);
            regenAct.act(() => generateBrandStrategy(fd), () => setFocusNote(""));
          }}
        >
          <label className="block">
            <span className="label">Strategic direction or feedback <span className="quiet font-normal">(optional — e.g. focus on enterprise CFOs, emphasize Mumbai flagship, or incorporate new competitor audit)</span></span>
            <textarea className="field" rows={2} value={focusNote} onChange={(e) => setFocusNote(e.target.value)} placeholder="Tell the strategist what changed or what territory to sharpen..." />
          </label>
          <div className="flex flex-wrap items-center gap-4">
            <button className="btn btn-line" disabled={regenAct.pending}>{regenAct.pending ? "Rebuilding strategy…" : "Regenerate Brand Strategy"}</button>
            <Note result={regenAct.result} />
          </div>
        </form>
      </Section>
    </div>
  );
}
