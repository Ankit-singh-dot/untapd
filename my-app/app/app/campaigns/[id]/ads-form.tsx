"use client";

import { useState } from "react";
import { Note, useAct } from "@/components/app/act";
import { makeAds, setCampaign } from "@/lib/actions";

export function AdsForm({ id, offer: initial }: { id: string; offer: string }) {
  const [offer, setOffer] = useState(initial);
  const { pending, result, act } = useAct();
  return (
    <form className="max-w-3xl space-y-3" onSubmit={(e) => { e.preventDefault(); act(() => makeAds(id, offer)); }}>
      <label><span className="label">What are you advertising?</span><input className="field" value={offer} maxLength={400} onChange={(e) => setOffer(e.target.value)} placeholder="Free 30 minute kitchen planning visit, Pune only" /></label>
      <div className="flex items-center gap-4"><button className="btn btn-main" disabled={pending || offer.trim().length < 5}>{pending ? "Writing…" : initial ? "Write again" : "Write the ads"}</button><Note result={result} /></div>
    </form>
  );
}

export function Budget({ id, value }: { id: string; value: number | null }) {
  const [v, setV] = useState(value?.toString() ?? "");
  const { result, act } = useAct();
  return <><input aria-label="Budget" inputMode="numeric" className="field num" value={v} placeholder="Not set" onChange={(e) => setV(e.target.value.replace(/\D/g, ""))} onBlur={() => v !== (value?.toString() ?? "") && act(() => setCampaign(id, { budget: v }))} />{result && !result.ok && <Note result={result} />}</>;
}
