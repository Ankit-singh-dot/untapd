"use client";

import { Eye, MessageCircle, Repeat2, ThumbsUp } from "lucide-react";
import { useRef } from "react";
import { Note, useAct } from "@/components/app/act";
import { savePostStats } from "@/lib/actions";
import { ago, percent, short } from "@/lib/numbers";
import { engagementRate, STAT_KEYS, STAT_LABEL, type PostStats } from "@/lib/types";
import { cn } from "@/lib/utils";

const ICON = { views: Eye, likes: ThumbsUp, comments: MessageCircle, reposts: Repeat2 } as const;

/** Icons with counts. `only` picks which ones, so the calendar can show just likes and comments. */
export function StatLine({ stats, only = STAT_KEYS, className }: { stats: PostStats; only?: readonly (typeof STAT_KEYS)[number][]; className?: string }) {
  const shown = only.filter((k) => typeof stats[k] === "number");
  if (!shown.length) return null;
  return (
    <span className={cn("num flex flex-wrap items-center gap-x-3 gap-y-1", className)}>
      {shown.map((k) => {
        const Icon = ICON[k];
        return (
          <span key={k} className="inline-flex items-center gap-1" title={`${stats[k]!.toLocaleString("en-IN")} ${STAT_LABEL[k].toLowerCase()}`}>
            <Icon aria-hidden className="size-[0.95em] shrink-0 opacity-70" strokeWidth={2} />
            <span>{short(stats[k]!)}</span>
            <span className="sr-only">{STAT_LABEL[k].toLowerCase()}</span>
          </span>
        );
      })}
    </span>
  );
}

/** Big numbers for the post page: one tile each, plus engagement when views are known. */
export function StatTiles({ stats }: { stats: PostStats }) {
  const rate = engagementRate(stats);
  return (
    <dl className="grid grid-cols-2 gap-px overflow-hidden border border-ink/15 bg-ink/15 sm:grid-cols-4">
      {STAT_KEYS.map((k) => {
        const Icon = ICON[k];
        return (
          <div key={k} className="bg-white px-4 py-3.5">
            <dt className="quiet flex items-center gap-1.5 text-sm"><Icon aria-hidden className="size-3.5" />{STAT_LABEL[k]}</dt>
            <dd className="num mt-1 font-display text-3xl font-medium tracking-[-0.03em]">{typeof stats[k] === "number" ? stats[k]!.toLocaleString("en-IN") : <span className="quiet text-xl">–</span>}</dd>
          </div>
        );
      })}
      {rate !== null && (
        <div className="col-span-2 flex items-baseline justify-between gap-3 bg-white px-4 py-3 sm:col-span-4">
          <dt className="quiet text-sm">Engagement: likes, comments and reposts for every 100 views</dt>
          <dd className="num font-medium">{percent(rate)}</dd>
        </div>
      )}
    </dl>
  );
}

const SOURCE: Record<PostStats["source"], string> = { linkedin: "From LinkedIn", facebook: "From Facebook", instagram: "From Instagram", manual: "Typed in" };

export function Source({ stats }: { stats: PostStats }) {
  return <span className="quiet text-sm">{SOURCE[stats.source] ?? "Typed in"}, {ago(stats.updatedAt)}</span>;
}

/** Four boxes for numbers read off the platform. Filled with what is known, so updating is one change and Save. */
export function StatsForm({ postId, stats, onDone, autoFocus }: { postId: string; stats: PostStats | null; onDone?: () => void; autoFocus?: boolean }) {
  const { pending, result, act } = useAct();
  const ref = useRef<HTMLFormElement>(null);
  return (
    <form
      ref={ref}
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        act(() => savePostStats(postId, data), onDone);
      }}
    >
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {STAT_KEYS.map((k, i) => (
          <label key={k} className="block">
            <span className="label">{STAT_LABEL[k]}</span>
            <input name={k} inputMode="numeric" pattern="[0-9]*" autoComplete="off" autoFocus={autoFocus && i === 0} defaultValue={stats?.[k] ?? ""} className="field num" placeholder="0" />
          </label>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <button className="btn btn-main" disabled={pending}>{pending ? "Saving…" : "Save numbers"}</button>
        <Note result={result} />
      </div>
    </form>
  );
}
