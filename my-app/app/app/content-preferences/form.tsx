"use client";

import { useState } from "react";
import { Note, useAct } from "@/components/app/act";
import { savePreferences } from "@/lib/actions";

export function RulesForm({ initial }: { initial: Parameters<typeof savePreferences>[0] }) {
  const [f, setF] = useState(initial);
  const { pending, result, act } = useAct();
  return (
    <form className="max-w-2xl space-y-5" onSubmit={(e) => { e.preventDefault(); act(() => savePreferences(f)); }}>
      <label className="block"><span className="label">Language</span><select className="field" value={f.language} onChange={(e) => setF({ ...f, language: e.target.value })}>{[...new Set([f.language, "English (US)", "English (UK)", "English (India)", "Hindi", "Hinglish", "Spanish", "French", "German", "Arabic"])].map((l) => <option key={l}>{l}</option>)}</select></label>
      <label className="block"><span className="label">Words never to use</span><textarea className="field" value={f.avoid} onChange={(e) => setF({ ...f, avoid: e.target.value })} placeholder="cheap, hustle, best in class" /></label>
      <label className="block"><span className="label">Where buyers are</span><input className="field" value={f.locations} onChange={(e) => setF({ ...f, locations: e.target.value })} placeholder="Mumbai, Pune" /></label>
      <p className="quiet leading-relaxed">Already built in: no invented numbers, customers or quotes, no emoji, no exclamation marks, and none of the phrases that make copy sound machine-made. Any figure not on your site is held for you to check.</p>
      <div className="flex items-center gap-4"><button className="btn btn-main" disabled={pending}>{pending ? "Saving…" : "Save rules"}</button><Note result={result} /></div>
    </form>
  );
}
