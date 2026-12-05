"use client";

import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Creative } from "@/components/app/post-frame";
import { Source, StatLine, StatsForm } from "@/components/app/stats";
import { hasNumbers, percent } from "@/lib/numbers";
import { engagementRate, PLATFORM_LABEL } from "@/lib/types";
import type { PostView } from "@/lib/view";

/** One posted item: what went out, when, and how it did. Numbers can be added right here, without leaving the list. */
export function PostedRow({ post }: { post: PostView }) {
  const [editing, setEditing] = useState(false);
  const stats = hasNumbers(post.stats) ? post.stats : null;
  const rate = engagementRate(stats);
  return (
    <li className="border-t border-ink/15 py-5">
      <div className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-4 sm:grid-cols-[6rem_minmax(0,1fr)_auto] sm:gap-6">
        <Link href={`/app/posts/${post.id}`} className="block self-start" tabIndex={-1} aria-hidden><Creative post={post} /></Link>
        <div className="min-w-0">
          <p className="quiet num text-sm">{PLATFORM_LABEL[post.platform]}, posted {post.postedLabel ?? post.dayLabel}</p>
          <Link href={`/app/posts/${post.id}`} className="mt-1 line-clamp-2 block font-medium leading-snug hover:text-brand">{post.headline}</Link>
          <div className="mt-2.5 flex flex-wrap items-center gap-x-5 gap-y-2 text-[0.9375rem]">
            {stats ? <StatLine stats={stats} /> : <span className="quiet">No numbers yet</span>}
            {rate !== null && <span className="num quiet">{percent(rate)} engaged</span>}
          </div>
        </div>
        <div className="col-span-2 flex flex-wrap items-center gap-x-5 gap-y-2 sm:col-span-1 sm:flex-col sm:items-end sm:justify-between">
          {stats && <Source stats={stats} />}
          <div className="flex items-center gap-4">
            <button type="button" className="btn btn-text text-[0.9375rem]" aria-expanded={editing} onClick={() => setEditing(!editing)}>{editing ? "Close" : stats ? "Update numbers" : "Add numbers"}</button>
            {post.postedUrl && <a href={post.postedUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[0.9375rem] underline underline-offset-4">Open<ArrowUpRight aria-hidden className="size-3.5" /><span className="sr-only"> on {PLATFORM_LABEL[post.platform]}</span></a>}
          </div>
        </div>
      </div>
      {editing && (
        <div className="sheet arrive mt-4 p-4 sm:ml-[7.5rem] sm:p-5">
          <p className="quiet mb-3 text-[0.9375rem]">Copy these from the post on {PLATFORM_LABEL[post.platform]}. Leave a box empty if you cannot see it.</p>
          <StatsForm postId={post.id} stats={post.stats} autoFocus onDone={() => setEditing(false)} />
        </div>
      )}
    </li>
  );
}
