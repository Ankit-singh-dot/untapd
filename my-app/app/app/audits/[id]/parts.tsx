"use client";
/* eslint-disable @next/next/no-img-element -- report pictures are small data URLs the image optimiser cannot take */

import { useState } from "react";
import { ActForm, Note, useAct } from "@/components/app/act";
import { requestRework, saveInstagramPictures } from "@/lib/actions";
import type { InstagramPost } from "@/lib/audit/types";
import { cn } from "@/lib/utils";

export function Rework({ reportId, done, name }: { reportId: string; done: boolean; name: string }) {
  if (done) return <p className="leading-relaxed">We have your request and will be in touch within a day.</p>;
  return (
    <ActForm action={(f) => requestRework(reportId, f)} submit="Let's rework my brand" busy="Sending…">
      <div className="grid gap-4 sm:grid-cols-2">
        <label><span className="label">Your name</span><input name="name" required defaultValue={name} className="field" /></label>
        <label><span className="label">Phone or email</span><input name="contact" required className="field" placeholder="+91 98… or you@brand.com" /></label>
      </div>
      <label className="block"><span className="label">Anything we should know <span className="quiet font-normal">(optional)</span></span><textarea name="note" rows={3} className="field" placeholder="A launch date, a budget, what you have tried" /></label>
    </ActForm>
  );
}

/** Pick Instagram posts to keep in the Brand kit, for use in creatives. */
export function PostPicker({ reportId, posts }: { reportId: string; posts: InstagramPost[] }) {
  const [chosen, setChosen] = useState<string[]>([]);
  const { pending, result, act } = useAct();
  const toggle = (id: string) => setChosen((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id].slice(-12)));
  return (
    <div>
      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
        {posts.map((p) => (
          <li key={p.id}>
            <button type="button" aria-pressed={chosen.includes(p.id)} onClick={() => toggle(p.id)} className={cn("relative block aspect-square w-full cursor-pointer overflow-hidden bg-ink/5 outline-offset-2", chosen.includes(p.id) && "outline-3 outline-brand")}>
              {p.thumb ? <img src={p.thumb} alt={p.caption.slice(0, 80) || "Instagram post"} className="size-full object-cover" /> : <span className="quiet p-2 text-xs">{p.type}</span>}
              <span className="num absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 px-2 pb-1 pt-4 text-left text-xs text-white">♥ {p.likes.toLocaleString("en-IN")} · {p.comments}</span>
              {chosen.includes(p.id) && <span aria-hidden className="absolute right-1.5 top-1.5 grid size-6 place-items-center rounded-full bg-brand text-sm text-white">✓</span>}
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex flex-wrap items-center gap-4">
        <button type="button" className="btn btn-line" disabled={pending || !chosen.length} onClick={() => act(() => saveInstagramPictures(reportId, chosen), () => setChosen([]))}>
          {pending ? "Saving…" : chosen.length ? `Save ${chosen.length} to Brand kit` : "Choose pictures to save"}
        </button>
        <Note result={result} />
      </div>
    </div>
  );
}
