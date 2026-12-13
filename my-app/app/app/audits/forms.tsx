"use client";

import { useEffect, useState } from "react";
import { Note, useAct } from "@/components/app/act";
import type { Result } from "@/lib/actions";

const STEPS = {
  seo: ["Reading your pages", "Checking titles, descriptions and headings", "Testing speed with Google", "Reading robots.txt and the sitemap", "Checking what AI assistants can see", "Looking up the domain", "Finding keyword gaps", "Writing your fixes"],
  brand: ["Reading your website", "Finding the logo, colours and fonts", "Collecting your pictures", "Reading your Instagram", "Looking at your posts", "Judging the message", "Writing your strategy"],
};

/** The audit form. While it runs, the steps it is working through are shown, so a 30-second wait reads as progress. */
export function AuditStart({ kind, action, website, instagram }: { kind: "seo" | "brand"; action: (f: FormData) => Promise<Result>; website: string; instagram?: string }) {
  const { pending, result, act } = useAct();
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (!pending) return;
    const t = setInterval(() => setStep((s) => Math.min(s + 1, STEPS[kind].length - 1)), kind === "seo" ? 4500 : 5500);
    return () => clearInterval(t);
  }, [pending, kind]);
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); const data = new FormData(e.currentTarget); setStep(0); act(() => action(data)); }}>
      <label className="block"><span className="label">Website</span><input name="website" defaultValue={website} required className="field" placeholder="yourbrand.com" disabled={pending} /></label>
      {kind === "brand" && <label className="block"><span className="label">Instagram <span className="quiet font-normal">(Business or Creator account)</span></span><input name="instagram" defaultValue={instagram} className="field" placeholder="@yourbrand" disabled={pending} /></label>}
      <div className="flex flex-wrap items-center gap-4">
        <button className="btn btn-main" disabled={pending}>{pending ? "Working…" : kind === "seo" ? "Run SEO audit" : "Run brand audit"}</button>
        <Note result={result} />
      </div>
      {pending && (
        <ol aria-live="polite" className="space-y-1.5 pt-2 text-[0.9375rem]">
          {STEPS[kind].slice(0, step + 1).map((s, i) => (
            <li key={s} className={i < step ? "quiet" : "font-medium"}><span aria-hidden className="mr-2 inline-block w-4">{i < step ? "✓" : "…"}</span>{s}</li>
          ))}
        </ol>
      )}
    </form>
  );
}
