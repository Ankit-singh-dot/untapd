"use client";

import { useEffect, useState } from "react";
import { Note, useAct } from "@/components/app/act";
import type { Result } from "@/lib/actions";

const STEPS: Record<"seo" | "brand" | "social" | "branch", string[]> = {
  seo: ["Reading your pages", "Checking titles, descriptions and headings", "Testing speed with Google", "Reading robots.txt and the sitemap", "Checking what AI assistants can see", "Looking up the domain", "Finding keyword gaps", "Writing your fixes"],
  brand: ["Reading your website", "Finding the logo, colours and fonts", "Collecting your pictures", "Reading your Instagram", "Checking trust & competitor differentiation", "Judging buyer objection coverage", "Writing your brand verdict"],
  social: ["Checking channel-market fit", "Reading connected APIs & public feeds", "Analyzing bio & link-in-bio funnel", "Evaluating post hooks & format mix", "Comparing against saved competitors", "Writing bio rewrites & 14-day sprint"],
  branch: ["Loading branch locations", "Crawling each branch landing page", "Verifying NAP & LocalBusiness schema", "Checking local booking CTAs & city SEO", "Analyzing ratings & customer review themes", "Building branch scorecard & playbook"],
};

function StepProgress({ kind, step }: { kind: keyof typeof STEPS; step: number }) {
  return (
    <ol aria-live="polite" className="space-y-1.5 pt-2 text-[0.9375rem]">
      {STEPS[kind].slice(0, step + 1).map((s, i) => (
        <li key={s} className={i < step ? "quiet" : "font-medium"}><span aria-hidden className="mr-2 inline-block w-4">{i < step ? "✓" : "…"}</span>{s}</li>
      ))}
    </ol>
  );
}

export function AuditStart({ kind, action, website, instagram }: { kind: "seo" | "brand"; action: (f: FormData) => Promise<Result>; website: string; instagram?: string }) {
  const { pending, result, act } = useAct();
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (!pending) return;
    const t = setInterval(() => setStep((s) => Math.min(s + 1, STEPS[kind].length - 1)), kind === "seo" ? 4500 : 5000);
    return () => clearInterval(t);
  }, [pending, kind]);
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); const data = new FormData(e.currentTarget); setStep(0); act(() => action(data)); }}>
      <label className="block"><span className="label">Website</span><input name="website" defaultValue={website} required className="field" placeholder="yourbrand.com" disabled={pending} /></label>
      {kind === "brand" && <label className="block"><span className="label">Instagram <span className="quiet font-normal">(optional, Business or Creator)</span></span><input name="instagram" defaultValue={instagram} className="field" placeholder="@yourbrand" disabled={pending} /></label>}
      <div className="flex flex-wrap items-center gap-4">
        <button className="btn btn-main" disabled={pending}>{pending ? "Working…" : kind === "seo" ? "Run SEO audit" : "Run brand audit"}</button>
        <Note result={result} />
      </div>
      {pending && <StepProgress kind={kind} step={step} />}
    </form>
  );
}

export function SocialAuditForm({
  action,
  handles,
  connected,
}: {
  action: (f: FormData) => Promise<Result>;
  handles: { instagram?: string; linkedin?: string; youtube?: string; twitter?: string; facebook?: string };
  connected: { platform: string; accountName: string }[];
}) {
  const { pending, result, act } = useAct();
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (!pending) return;
    const t = setInterval(() => setStep((s) => Math.min(s + 1, STEPS.social.length - 1)), 4200);
    return () => clearInterval(t);
  }, [pending]);

  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); const data = new FormData(e.currentTarget); setStep(0); act(() => action(data)); }}>
      {connected.length > 0 && (
        <div className="flex flex-wrap gap-2 text-xs">
          {connected.map((c) => (
            <span key={c.platform} className="border border-[#15803d]/30 bg-[#15803d]/10 px-2.5 py-1 font-medium text-[#15803d]">
              ✓ {c.platform}: {c.accountName} (live API)
            </span>
          ))}
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <label><span className="label">Instagram</span><input name="instagram" defaultValue={handles.instagram ?? ""} className="field" placeholder="@yourbrand" disabled={pending} /></label>
        <label><span className="label">Facebook Page URL</span><input name="facebook" defaultValue={handles.facebook ?? ""} className="field" placeholder="facebook.com/yourpage" disabled={pending} /></label>
        <label><span className="label">LinkedIn Company / Profile URL</span><input name="linkedin" defaultValue={handles.linkedin ?? ""} className="field" placeholder="linkedin.com/company/..." disabled={pending} /></label>
        <label><span className="label">YouTube URL or @handle</span><input name="youtube" defaultValue={handles.youtube ?? ""} className="field" placeholder="@yourchannel" disabled={pending} /></label>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="label">Feed / Analytics Screenshots <span className="quiet font-normal">(up to 6 PNG/JPG)</span></span>
          <input type="file" name="screenshots" multiple accept="image/png,image/jpeg,image/webp" className="field py-1.5 text-sm" disabled={pending} />
        </label>
        <label className="block">
          <span className="label">LinkedIn / Meta CSV or XLSX export <span className="quiet font-normal">(optional)</span></span>
          <input type="file" name="analyticsFile" accept=".csv,.xls,.xlsx" className="field py-1.5 text-sm" disabled={pending} />
        </label>
      </div>
      <label className="block">
        <span className="label">Recent captions, bio, or metrics notes <span className="quiet font-normal">(optional — for LinkedIn/X or extra context)</span></span>
        <textarea name="snapshotNotes" rows={2} className="field" placeholder="Paste recent post hooks, follower counts, or ad results..." disabled={pending} />
      </label>
      <div className="flex flex-wrap items-center gap-4">
        <button className="btn btn-main" disabled={pending}>{pending ? "Auditing IG, FB & LinkedIn…" : "Run social audit"}</button>
        <Note result={result} />
      </div>
      {pending && <StepProgress kind="social" step={step} />}
    </form>
  );
}

export function BranchAuditForm({
  action,
  branchCount,
  website,
}: {
  action: (f: FormData) => Promise<Result>;
  branchCount: number;
  website: string;
}) {
  const { pending, result, act } = useAct();
  const [step, setStep] = useState(0);
  const [showQuickAdd, setShowQuickAdd] = useState(branchCount === 0);
  useEffect(() => {
    if (!pending) return;
    const t = setInterval(() => setStep((s) => Math.min(s + 1, STEPS.branch.length - 1)), 4000);
    return () => clearInterval(t);
  }, [pending]);

  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); const data = new FormData(e.currentTarget); setStep(0); act(() => action(data)); }}>
      <p className="text-[0.9375rem]">
        {branchCount > 0
          ? `${branchCount} saved ${branchCount === 1 ? "branch" : "branches"} ready to audit.`
          : "No branches saved yet — add your first branch below (or manage all branches under Brand)."}
      </p>
      {branchCount > 0 && (
        <button type="button" className="btn btn-text text-[0.9375rem]" onClick={() => setShowQuickAdd((s) => !s)}>
          {showQuickAdd ? "Hide add branch fields" : "+ Add another branch before running"}
        </button>
      )}
      {showQuickAdd && (
        <div className="grid gap-3 border-l-2 border-ink/15 pl-4 sm:grid-cols-2">
          <label><span className="label">Branch / Outlet name</span><input name="name" required={branchCount === 0} className="field" placeholder="Bandra Studio" disabled={pending} /></label>
          <label><span className="label">City / Area</span><input name="city" required={branchCount === 0} className="field" placeholder="Mumbai" disabled={pending} /></label>
          <label><span className="label">Branch landing page URL</span><input name="pageUrl" defaultValue={website} className="field" placeholder="yourbrand.com/mumbai" disabled={pending} /></label>
          <label><span className="label">Phone number</span><input name="phone" className="field" placeholder="+91 98..." disabled={pending} /></label>
          <label><span className="label">Google Maps / GBP URL</span><input name="gbpUrl" className="field" placeholder="https://maps.google.com/..." disabled={pending} /></label>
          <div className="grid grid-cols-2 gap-2">
            <label><span className="label">Rating (1–5)</span><input name="rating" inputMode="decimal" className="field" placeholder="4.4" disabled={pending} /></label>
            <label><span className="label">Reviews</span><input name="reviewCount" inputMode="numeric" className="field" placeholder="68" disabled={pending} /></label>
          </div>
          <label className="sm:col-span-2"><span className="label">Street address</span><input name="address" className="field" placeholder="14th Road, Bandra West" disabled={pending} /></label>
          <label className="sm:col-span-2"><span className="label">Customer review themes / feedback <span className="quiet font-normal">(optional)</span></span><textarea name="reviewNotes" rows={2} className="field" placeholder="e.g. Customers love staff warmth, complain about weekend wait times..." disabled={pending} /></label>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-4">
        <button className="btn btn-main" disabled={pending}>{pending ? "Auditing branches…" : branchCount > 0 ? `Run branch audit (${branchCount})` : "Add branch & run audit"}</button>
        <Note result={result} />
      </div>
      {pending && <StepProgress kind="branch" step={step} />}
    </form>
  );
}
