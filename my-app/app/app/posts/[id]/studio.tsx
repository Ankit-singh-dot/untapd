"use client";

import Link from "next/link";
import { useState } from "react";
import { ActButton, Copy, Note, useAct } from "@/components/app/act";
import { Dot } from "@/components/app/kit";
import { Pictures } from "@/components/app/new-post";
import { PostFrame, type FrameBrand } from "@/components/app/post-frame";
import { ArrowUpRight } from "lucide-react";
import { Source, StatsForm, StatTiles } from "@/components/app/stats";
import { clearChecks, deletePost, markPosted, postNowToLinkedIn, postNowToMeta, refreshLinkedInStats, refreshMetaStats, rewritePost, setPostStatus, unpost, updatePost } from "@/lib/actions";
import { hasNumbers } from "@/lib/numbers";
import { FORMAT_LABEL, HOW_TO, LAYOUTS, pageName, PLATFORM_LABEL, STATUS_LABEL } from "@/lib/types";
import type { PostView } from "@/lib/view";
import { cn } from "@/lib/utils";

const LAYOUT_LABEL = { photo: "Full picture", band: "Picture with words below", split: "Half and half", type: "Words only" } as const;
const TABS = ["Publish", "Edit", "Why"] as const;

export function Studio({ post, brand, pictures, account = null, autoStats = false }: { post: PostView; brand: FrameBrand; pictures: { id: string; shows: string }[]; account?: string | null; autoStats?: boolean }) {
  const [tab, setTab] = useState<(typeof TABS)[number]>(post.status === "PENDING_REVIEW" ? "Edit" : "Publish");
  const checks = post.detail.checks ?? [];
  return (
    <div>
      <header className="mb-8 flex flex-wrap items-end justify-between gap-5 border-b border-ink/15 pb-6">
        <div className="max-w-3xl">
          <p className="quiet flex flex-wrap items-center gap-2 text-[0.9375rem]"><Link href="/app/calendar" className="underline underline-offset-4">Calendar</Link><Dot status={post.status} />{STATUS_LABEL[post.status]}. {PLATFORM_LABEL[post.platform]} {FORMAT_LABEL[post.format]?.toLowerCase()}, {post.dayLabel}, {post.timeLabel}</p>
          <h1 className="head-1 mt-3">{post.headline}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {post.status === "PENDING_REVIEW" || post.status === "DRAFT"
            ? <ActButton className="btn btn-main" run={() => setPostStatus([post.id], "APPROVED")} busy="Saving…">Approve</ActButton>
            : post.status === "PUBLISHED" ? <ActButton run={() => unpost(post.id)}>Not posted after all</ActButton>
            : <ActButton run={() => setPostStatus([post.id], "PENDING_REVIEW")}>Back to review</ActButton>}
        </div>
      </header>
      {checks.length > 0 && (
        <div className="mb-8 flex flex-wrap items-center justify-between gap-3 border-l-4 border-[#d97706] bg-white px-4 py-3">
          <p>We could not find {checks.map((c) => `“${c}”`).join(", ")} on your site or in your answers. Make sure it is true.</p>
          <ActButton className="btn btn-line" run={() => clearChecks(post.id)}>It is correct</ActButton>
        </div>
      )}
      <div className="grid grid-cols-1 items-start gap-12 xl:grid-cols-[minmax(0,1fr)_minmax(0,28rem)]">
        <div className="flex justify-center xl:sticky xl:top-10"><PostFrame post={post} brand={brand} /></div>
        <div>
          <div className="mb-6 flex gap-6 border-b border-ink/15">{TABS.map((t) => <button key={t} type="button" aria-pressed={tab === t} onClick={() => setTab(t)} className={cn("-mb-px cursor-pointer border-b-2 pb-2.5 text-[1.0625rem]", tab === t ? "border-brand font-medium" : "quiet border-transparent")}>{t}</button>)}</div>
          {tab === "Publish" && (post.status === "PUBLISHED" ? <Posted post={post} autoStats={autoStats} /> : <Publish post={post} account={account} />)}
          {tab === "Edit" && <Edit key={post.v} post={post} pictures={pictures} />}
          {tab === "Why" && <Why post={post} />}
        </div>
      </div>
    </div>
  );
}

function Publish({ post, account }: { post: PostView; account: string | null }) {
  const how = HOW_TO[post.platform];
  const [url, setUrl] = useState(post.postedUrl ?? "");
  const { pending, result, act } = useAct();
  const text = [post.body, post.detail.hashtags?.join(" ")].filter(Boolean).join("\n\n");
  const slides = post.format === "CAROUSEL" ? (post.detail.slides?.length ?? 0) + 1 : 1;
  return (
    <div className="space-y-8">
      {isDirect(post.platform) && <PostNow post={post} account={account} />}
      <div>
        <h2 className="font-sans font-medium">1. Take the {slides > 1 ? "slides" : "picture"} and the words</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          {Array.from({ length: slides }, (_, i) => <a key={i} className="btn btn-line" href={`/api/creative/${post.id}?v=${post.v}&download${i ? `&slide=${i}` : ""}`}>{slides > 1 ? `Save slide ${i + 1}` : "Save picture"}</a>)}
          {post.platform === "EMAIL" && <Copy text={post.detail.subject ?? post.headline}>Copy subject</Copy>}
          {post.platform === "EMAIL" && post.detail.preheader && <Copy text={post.detail.preheader}>Copy preview line</Copy>}
          <Copy text={text}>Copy text</Copy>
        </div>
      </div>
      <div>
        <h2 className="font-sans font-medium">2. Post it</h2>
        <p className="quiet mt-1 text-[0.9375rem]">Good time: {how.when}</p>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 leading-relaxed">{how.steps.map((s) => <li key={s}>{s}</li>)}</ul>
        {how.open && <a className="btn btn-line mt-4" href={how.open} target="_blank" rel="noreferrer">Open {PLATFORM_LABEL[post.platform]}</a>}
      </div>
      <div>
        <h2 className="font-sans font-medium">3. Tell us it is out</h2>
        <form className="mt-3 space-y-3" onSubmit={(e) => { e.preventDefault(); act(() => markPosted(post.id, url)); }}>
          <input className="field" aria-label="Link to the post" placeholder="Link to the post, if you have it" value={url} onChange={(e) => setUrl(e.target.value)} />
          <div className="flex items-center gap-4"><button className="btn btn-main" disabled={pending}>{post.status === "PUBLISHED" ? "Update link" : "Mark as posted"}</button><Note result={result} /></div>
        </form>
      </div>
      <p className="quiet border-t border-ink/15 pt-5 text-[0.9375rem]">Want to know who clicks? Put a <Link href="/app/links" className="text-ink underline underline-offset-4">tracked link</Link> in it.</p>
    </div>
  );
}

function Edit({ post, pictures }: { post: PostView; pictures: { id: string; shows: string }[] }) {
  const [f, setF] = useState({ headline: post.headline, overlay: post.overlay, body: post.body, layout: post.layout, assetId: post.assetId, day: post.day, time: post.time, subject: post.detail.subject, preheader: post.detail.preheader, slides: post.detail.slides });
  const [note, setNote] = useState("");
  const save = useAct();
  const rewrite = useAct();
  const set = (patch: Partial<typeof f>) => setF((x) => ({ ...x, ...patch }));
  const layouts = LAYOUTS.filter((l) => f.assetId || l === "type");
  return (
    <div className="space-y-8">
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); rewrite.act(() => rewritePost(post.id, note)); }}>
        <label><span className="label">Ask for a change</span><input className="field" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Shorter, and mention the weekend slots" /></label>
        <div className="flex items-center gap-4"><button className="btn btn-line" disabled={rewrite.pending || note.trim().length < 3}>{rewrite.pending ? "Rewriting…" : "Rewrite"}</button><Note result={rewrite.result} /></div>
      </form>
      <form className="space-y-4 border-t border-ink/15 pt-6" onSubmit={(e) => { e.preventDefault(); save.act(() => updatePost(post.id, f)); }}>
        <label className="block"><span className="label">Words on the picture</span><input className="field" maxLength={120} value={f.overlay} onChange={(e) => set({ overlay: e.target.value })} /></label>
        <Pictures pictures={pictures} value={f.assetId ?? ""} onPick={(id) => set({ assetId: id || null, layout: id ? (f.layout === "type" ? "band" : f.layout) : "type" })} />
        <label className="block"><span className="label">Layout</span><select className="field" value={f.layout} onChange={(e) => set({ layout: e.target.value })}>{layouts.map((l) => <option key={l} value={l}>{LAYOUT_LABEL[l]}</option>)}</select></label>
        {post.platform === "EMAIL" && <><label className="block"><span className="label">Subject</span><input className="field" value={f.subject ?? ""} onChange={(e) => set({ subject: e.target.value })} /></label><label className="block"><span className="label">Preview line</span><input className="field" value={f.preheader ?? ""} onChange={(e) => set({ preheader: e.target.value })} /></label></>}
        {post.format === "CAROUSEL" && <fieldset className="space-y-2"><legend className="label">Slides after the cover</legend>{(f.slides ?? []).map((s, i) => <input key={i} aria-label={`Slide ${i + 2}`} className="field" maxLength={200} value={s} onChange={(e) => set({ slides: f.slides?.map((x, n) => (n === i ? e.target.value : x)) })} />)}{(f.slides?.length ?? 0) < 8 && <button type="button" className="btn btn-text" onClick={() => set({ slides: [...(f.slides ?? []), ""] })}>Add a slide</button>}</fieldset>}
        <label className="block"><span className="label">Title in the calendar</span><input className="field" maxLength={160} value={f.headline} onChange={(e) => set({ headline: e.target.value })} /></label>
        <label className="block"><span className="label">Text</span><textarea className="field min-h-48" value={f.body} onChange={(e) => set({ body: e.target.value })} /></label>
        <div className="grid grid-cols-2 gap-3"><label><span className="label">Date</span><input type="date" required className="field" value={f.day} onChange={(e) => set({ day: e.target.value })} /></label><label><span className="label">Time</span><input type="time" required className="field" value={f.time} onChange={(e) => set({ time: e.target.value })} /></label></div>
        <div className="flex items-center gap-4"><button className="btn btn-main" disabled={save.pending}>{save.pending ? "Saving…" : "Save changes"}</button><Note result={save.result} /></div>
      </form>
      <div className="border-t border-ink/15 pt-5"><ActButton className="btn btn-text text-[#b91c1c]" confirm="Delete this post? This cannot be undone." run={() => deletePost(post.id)}>Delete post</ActButton></div>
    </div>
  );
}

function Why({ post }: { post: PostView }) {
  const d = post.detail;
  return (
    <div className="space-y-6 leading-relaxed">
      {d.why ? <p className="text-lg">{d.why}</p> : <p className="quiet">There is no note for this post.</p>}
      {d.sourceQuote && <div className="border-t border-ink/15 pt-5"><h2 className="font-sans font-medium">From your site</h2><p className="mt-2 font-serif text-xl italic leading-snug">&ldquo;{d.sourceQuote}&rdquo;</p><p className="quiet mt-1 text-sm">{pageName(d.sourcePage)}</p></div>}
      {d.fromAnswer && <div className="border-t border-ink/15 pt-5"><h2 className="font-sans font-medium">From your answers</h2><p className="mt-1">{d.fromAnswer}</p></div>}
      {d.pillar && <div className="border-t border-ink/15 pt-5"><h2 className="font-sans font-medium">Part of</h2><p className="mt-1">{d.pillar}</p></div>}
    </div>
  );
}

type Direct = "LINKEDIN" | "FACEBOOK" | "INSTAGRAM";
const isDirect = (p: string): p is Direct => p === "LINKEDIN" || p === "FACEBOOK" || p === "INSTAGRAM";
/** Where a post goes, in words: a profile, a Page or an account. */
const WHERE: Record<Direct, string> = { LINKEDIN: "publicly as", FACEBOOK: "on the Facebook Page", INSTAGRAM: "on Instagram as" };

/** One click to post, once the account is connected and the post approved. The manual steps stay below as a fallback. */
function PostNow({ post, account }: { post: PostView; account: string | null }) {
  if (post.status === "PUBLISHED" || !isDirect(post.platform)) return null;
  const label = PLATFORM_LABEL[post.platform];
  if (!account) return <p className="border-l-4 border-brand bg-white px-4 py-3"><Link href="/app/integrations" className="underline underline-offset-4">Connect {label}</Link> to post this straight from here, or follow the steps below.</p>;
  if (post.status !== "APPROVED") return <p className="border-l-4 border-brand bg-white px-4 py-3">Approve this post to put it on {label} as {account} in one click.</p>;
  const slides = post.format === "CAROUSEL" ? (post.detail.slides?.length ?? 0) + 1 : 1;
  const what = slides > 1 ? `${slides} slides` : "picture";
  const run = post.platform === "LINKEDIN" ? () => postNowToLinkedIn(post.id) : () => postNowToMeta(post.id);
  return (
    <div className="border-b border-ink/15 pb-8">
      <h2 className="font-sans font-medium">Post it now</h2>
      <p className="quiet mt-1 text-[0.9375rem]">Goes out {WHERE[post.platform]} {account}, with the {what} and text shown here.{post.platform === "INSTAGRAM" && slides > 1 ? " Instagram shows them as a carousel." : ""}{post.platform === "FACEBOOK" && slides > 1 ? " Facebook shows them together in one post." : ""}</p>
      <div className="mt-3 flex flex-wrap items-center gap-4">
        <ActButton className="btn btn-main" busy="Posting…" confirm={`Post this to ${label} as ${account} now? Everyone will be able to see it.`} run={run}>Post to {label}</ActButton>
      </div>
      <p className="quiet mt-4 text-[0.9375rem]">Or post it yourself:</p>
    </div>
  );
}

/** After it is out: when, where, and how it did. The steps are kept below in case it is posted again somewhere. */
function Posted({ post, autoStats }: { post: PostView; autoStats: boolean }) {
  const stats = hasNumbers(post.stats) ? post.stats : null;
  const [editing, setEditing] = useState(!stats);
  const auto = autoStats && !!post.postedUrl && (post.platform === "LINKEDIN" || ((post.platform === "FACEBOOK" || post.platform === "INSTAGRAM") && !!post.detail.remoteId));
  const label = PLATFORM_LABEL[post.platform];
  const refresh = post.platform === "LINKEDIN" ? () => refreshLinkedInStats(post.id) : () => refreshMetaStats(post.platform as "FACEBOOK" | "INSTAGRAM", post.id);
  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <h2 className="head-2">Posted</h2>
          <p className="quiet num mt-1 text-[0.9375rem]">{post.postedLabel ?? `${post.dayLabel}, ${post.timeLabel}`}</p>
        </div>
        {post.postedUrl && <a href={post.postedUrl} target="_blank" rel="noreferrer" className="btn btn-line inline-flex items-center gap-1.5">Open on {PLATFORM_LABEL[post.platform]}<ArrowUpRight aria-hidden className="size-4" /></a>}
      </div>

      <div className="space-y-3">
        {stats ? <StatTiles stats={stats} /> : <p className="border-l-4 border-[#d97706] bg-white px-4 py-3 text-[0.9375rem]">No numbers yet. {auto ? `Update from ${label}, or copy` : "Copy"} them from the post, so you can see which posts people respond to.</p>}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          {stats && <Source stats={stats} />}
          {auto && <ActButton className="btn btn-text text-[0.9375rem]" busy="Updating…" run={refresh}>Update from {label}</ActButton>}
          {stats && <button type="button" className="btn btn-text text-[0.9375rem]" aria-expanded={editing} onClick={() => setEditing(!editing)}>{editing ? "Close" : "Type in numbers"}</button>}
          <Link href="/app/posted" className="btn btn-text text-[0.9375rem]">Compare with other posts</Link>
        </div>
        {editing && <div className="sheet arrive p-4 sm:p-5"><StatsForm postId={post.id} stats={post.stats} onDone={() => stats && setEditing(false)} /></div>}
      </div>

      <details className="border-t border-ink/15 pt-5">
        <summary className="cursor-pointer font-medium">Picture, text and link</summary>
        <div className="mt-6"><Publish post={post} account={null} /></div>
      </details>
    </div>
  );
}
