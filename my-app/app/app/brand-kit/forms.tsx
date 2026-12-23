"use client";

/* eslint-disable @next/next/no-img-element -- pictures come from signed-in routes the image optimiser cannot reach */
import { useRef, useState } from "react";
import { ActButton, Note, useAct } from "@/components/app/act";
import { saveBrand, saveBrandProfile, setPictureArchived, uploadPictures } from "@/lib/actions";
import {
  ARCHETYPES,
  ARCHETYPE_LABEL,
  BRAND_STAGES,
  MOTION_LABEL,
  SALES_MOTIONS,
  STAGE_LABEL,
  type BrandProfile,
} from "@/lib/types";
import { cn } from "@/lib/utils";

type Brand = Parameters<typeof saveBrand>[0];

export function BrandForm({ initial }: { initial: Brand }) {
  const [f, setF] = useState(initial);
  const { pending, result, act } = useAct();
  const set = (p: Partial<Brand>) => setF((x) => ({ ...x, ...p }));
  return (
    <form className="max-w-4xl space-y-5" onSubmit={(e) => { e.preventDefault(); act(() => saveBrand(f)); }}>
      <div className="grid gap-4 sm:grid-cols-2">
        <label><span className="label">Name</span><input required className="field" value={f.name} onChange={(e) => set({ name: e.target.value })} /></label>
        <label><span className="label">Website</span><input className="field" value={f.website} onChange={(e) => set({ website: e.target.value })} /></label>
      </div>
      <label className="block"><span className="label">What you do, in one line</span><textarea required className="field" value={f.oneLine} onChange={(e) => set({ oneLine: e.target.value })} /></label>
      <label className="block"><span className="label">Who buys</span><textarea className="field" value={f.audience} onChange={(e) => set({ audience: e.target.value })} /></label>
      <fieldset>
        <legend className="label">Colours, main one first</legend>
        <div className="flex flex-wrap gap-3">
          {f.palette.map((c, i) => (
            <div key={i} className="w-24"><input type="color" aria-label={`Colour ${i + 1}`} value={c} onChange={(e) => set({ palette: f.palette.map((x, n) => (n === i ? e.target.value : x)) })} className="h-16 w-full cursor-pointer" /><p className="num quiet text-sm">{c}</p>{f.palette.length > 1 && <button type="button" className="quiet cursor-pointer text-sm underline" onClick={() => set({ palette: f.palette.filter((_, n) => n !== i) })}>Remove</button>}</div>
          ))}
          {f.palette.length < 6 && <button type="button" className="grid h-16 w-24 cursor-pointer place-items-center border border-dashed border-ink/30 text-sm" onClick={() => set({ palette: [...f.palette, "#888888"] })}>Add</button>}
        </div>
      </fieldset>
      <label className="block max-w-sm"><span className="label">Typeface</span><input className="field" value={f.font} onChange={(e) => set({ font: e.target.value })} placeholder="Any Google Fonts name" /></label>
      <div className="flex items-center gap-4"><button className="btn btn-main" disabled={pending}>{pending ? "Saving…" : "Save brand"}</button><Note result={result} /></div>
    </form>
  );
}

export function Upload() {
  const { pending, result, act } = useAct();
  const input = useRef<HTMLInputElement>(null);
  const [tooBig, setTooBig] = useState(false);
  return (
    <div className="mb-6 flex flex-wrap items-center gap-4">
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,image/avif" multiple className="sr-only" id="pictures" onChange={(e) => {
        const files = [...(e.target.files ?? [])];
        if (!files.length) return;
        setTooBig(files.reduce((s, f) => s + f.size, 0) > 9_500_000);
        if (files.reduce((s, f) => s + f.size, 0) <= 9_500_000) { const data = new FormData(); files.forEach((f) => data.append("files", f)); act(() => uploadPictures(data)); }
        e.target.value = "";
      }} />
      <button type="button" className="btn btn-main" disabled={pending} onClick={() => input.current?.click()}>{pending ? "Adding…" : "Add pictures"}</button>
      {tooBig ? <p role="alert" className="text-[0.9375rem] text-[#b91c1c]">That is over 9 MB together. Add them a few at a time.</p> : <Note result={result} />}
    </div>
  );
}

export function PictureWall({ pictures }: { pictures: { id: string; shows: string; off: boolean; from: string | null }[] }) {
  return (
    <ul className="columns-2 gap-4 md:columns-3 xl:columns-4">
      {pictures.map((p) => (
        <li key={p.id} className="mb-5 break-inside-avoid">
          <img src={`/api/media/${p.id}?w=640`} alt={p.shows} loading="lazy" className={cn("w-full", p.off && "opacity-30 grayscale")} />
          <p className="quiet mt-1.5 text-sm leading-snug">{p.shows}</p>
          <ActButton className="btn btn-text text-sm" run={setPictureArchived.bind(null, p.id, !p.off)}>{p.off ? "Use again" : "Leave out"}</ActButton>
        </li>
      ))}
    </ul>
  );
}

export function BrandProfileForm({ initial }: { initial: BrandProfile }) {
  const [f, setF] = useState<BrandProfile>(initial);
  const { pending, result, act } = useAct();
  const set = (p: Partial<BrandProfile>) => setF((x) => ({ ...x, ...p }));
  const setHandle = (k: keyof BrandProfile["socialHandles"], v: string) =>
    setF((x) => ({ ...x, socialHandles: { ...x.socialHandles, [k]: v } }));

  return (
    <form className="max-w-4xl space-y-5" onSubmit={(e) => { e.preventDefault(); act(() => saveBrandProfile(f)); }}>
      <div className="grid gap-4 sm:grid-cols-3">
        <label>
          <span className="label">Business model</span>
          <select className="field" value={f.archetype} onChange={(e) => set({ archetype: e.target.value as BrandProfile["archetype"] })}>
            {ARCHETYPES.map((a) => <option key={a} value={a}>{ARCHETYPE_LABEL[a]}</option>)}
          </select>
        </label>
        <label>
          <span className="label">Stage</span>
          <select className="field" value={f.stage} onChange={(e) => set({ stage: e.target.value as BrandProfile["stage"] })}>
            {BRAND_STAGES.map((s) => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}
          </select>
        </label>
        <label>
          <span className="label">How buyers convert</span>
          <select className="field" value={f.salesMotion} onChange={(e) => set({ salesMotion: e.target.value as BrandProfile["salesMotion"] })}>
            {SALES_MOTIONS.map((m) => <option key={m} value={m}>{MOTION_LABEL[m]}</option>)}
          </select>
        </label>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <label><span className="label">Ticket size / AOV</span><input className="field" value={f.ticketSize} onChange={(e) => set({ ticketSize: e.target.value })} placeholder="e.g. ₹1,500 AOV or ₹1L/mo retainer" /></label>
        <label><span className="label">Target geography</span><input className="field" value={f.geography} onChange={(e) => set({ geography: e.target.value })} placeholder="e.g. Mumbai, Pan-India, US" /></label>
        <label><span className="label">Monthly marketing budget</span><input className="field" value={f.monthlyBudget} onChange={(e) => set({ monthlyBudget: e.target.value })} placeholder="e.g. ₹0 organic / ₹75k ads" /></label>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <label><span className="label">Current biggest bottleneck</span><textarea className="field" rows={2} value={f.bottleneck} onChange={(e) => set({ bottleneck: e.target.value })} placeholder="What stops buyers from choosing or trusting you right now?" /></label>
        <label><span className="label">Core differentiator</span><textarea className="field" rows={2} value={f.differentiator} onChange={(e) => set({ differentiator: e.target.value })} placeholder="What do you do better than anyone else in your space?" /></label>
      </div>
      <fieldset className="border-t border-ink/10 pt-4">
        <legend className="label mb-3">Social handles &amp; profile URLs (used across Social &amp; Brand Audits)</legend>
        <div className="grid gap-3 sm:grid-cols-3">
          <label><span className="label">Instagram</span><input className="field" value={f.socialHandles.instagram ?? ""} onChange={(e) => setHandle("instagram", e.target.value)} placeholder="@yourbrand" /></label>
          <label><span className="label">LinkedIn URL</span><input className="field" value={f.socialHandles.linkedin ?? ""} onChange={(e) => setHandle("linkedin", e.target.value)} placeholder="linkedin.com/company/..." /></label>
          <label><span className="label">YouTube URL or @handle</span><input className="field" value={f.socialHandles.youtube ?? ""} onChange={(e) => setHandle("youtube", e.target.value)} placeholder="@channel" /></label>
          <label><span className="label">X / Twitter</span><input className="field" value={f.socialHandles.twitter ?? ""} onChange={(e) => setHandle("twitter", e.target.value)} placeholder="@handle" /></label>
          <label><span className="label">Facebook Page URL</span><input className="field" value={f.socialHandles.facebook ?? ""} onChange={(e) => setHandle("facebook", e.target.value)} placeholder="facebook.com/..." /></label>
        </div>
      </fieldset>
      <div className="flex items-center gap-4">
        <button className="btn btn-main" disabled={pending}>{pending ? "Saving…" : "Save brand context"}</button>
        <Note result={result} />
      </div>
    </form>
  );
}
