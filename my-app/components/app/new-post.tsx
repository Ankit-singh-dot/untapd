"use client";

/* eslint-disable @next/next/no-img-element -- pictures come from signed-in routes the image optimiser cannot reach */
import { useState } from "react";
import { ActForm } from "@/components/app/act";
import { draftPost } from "@/lib/actions";
import { PLATFORM_LABEL } from "@/lib/types";
import { cn } from "@/lib/utils";

export function NewPost({ day, pictures, campaigns, campaignId }: { day: string; pictures: { id: string; shows: string }[]; campaigns: { id: string; title: string }[]; campaignId?: string }) {
  const [picked, setPicked] = useState("");
  const [platform, setPlatform] = useState("LINKEDIN");
  return (
    <ActForm action={draftPost} submit="Write it" busy="Writing…">
      <label className="block"><span className="label">What is it about?</span><textarea name="angle" required maxLength={600} className="field" placeholder="We just finished the Sharma kitchen. The tricky part was the corner window." /></label>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <label><span className="label">Channel</span><select name="platform" value={platform} onChange={(e) => setPlatform(e.target.value)} className="field">{(["LINKEDIN", "INSTAGRAM", "TWITTER", "FACEBOOK", "EMAIL", "BLOG"] as const).map((p) => <option key={p} value={p}>{PLATFORM_LABEL[p]}</option>)}</select></label>
        <label><span className="label">Format</span><select name="format" className="field" disabled={platform === "EMAIL" || platform === "BLOG"}><option value="STILL_IMAGE">Picture</option><option value="CAROUSEL">Carousel</option></select></label>
        <label><span className="label">Date</span><input type="date" name="day" required defaultValue={day} className="field" /></label>
        <label><span className="label">Campaign</span><select name="campaignId" defaultValue={campaignId ?? ""} className="field"><option value="">None</option>{campaigns.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</select></label>
      </div>
      <input type="hidden" name="assetId" value={picked} />
      {pictures.length > 0 && <Pictures pictures={pictures} value={picked} onPick={setPicked} />}
    </ActForm>
  );
}

export function Pictures({ pictures, value, onPick }: { pictures: { id: string; shows: string }[]; value: string; onPick: (id: string) => void }) {
  return (
    <div>
      <span className="label">Picture</span>
      <div className="flex flex-wrap gap-2">
        <button type="button" aria-pressed={!value} onClick={() => onPick("")} className={cn("grid size-16 cursor-pointer place-items-center border text-sm", !value ? "border-2 border-brand" : "border-ink/20")}>None</button>
        {pictures.map((p) => <button key={p.id} type="button" aria-pressed={value === p.id} title={p.shows} onClick={() => onPick(p.id)} className={cn("size-16 cursor-pointer overflow-hidden", value === p.id && "outline-[3px] outline-offset-2 outline-brand outline-solid")}><img src={`/api/media/${p.id}?w=320`} alt={p.shows} className="size-full object-cover" loading="lazy" /></button>)}
      </div>
    </div>
  );
}
