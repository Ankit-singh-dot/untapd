"use client";

/* eslint-disable @next/next/no-img-element -- pictures come from signed-in routes the image optimiser cannot reach */
import { useRef, useState } from "react";
import { ActButton, Note, useAct } from "@/components/app/act";
import { saveBrand, setPictureArchived, uploadPictures } from "@/lib/actions";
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
