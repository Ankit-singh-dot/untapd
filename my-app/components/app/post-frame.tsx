"use client";

/* eslint-disable @next/next/no-img-element -- pictures come from signed-in routes the image optimiser cannot reach */
import { useState } from "react";
import type { PlatformName, PostDetail } from "@/lib/types";
import { cn } from "@/lib/utils";

export interface FramePost { id: string; platform: PlatformName; format: string; headline: string; body: string; detail: PostDetail; v: number }
export interface FrameBrand { name: string; hasLogo: boolean; colour: string; site: string }

const RATIO: Record<PlatformName, string> = { LINKEDIN: "1/1", INSTAGRAM: "4/5", TWITTER: "16/9", FACEBOOK: "1/1", EMAIL: "16/9", BLOG: "16/9", YOUTUBE: "16/9" };

export function Creative({ post, slide = 0, className }: { post: Pick<FramePost, "id" | "v" | "platform" | "headline">; slide?: number; className?: string }) {
  const src = `/api/creative/${post.id}?v=${post.v}${slide ? `&slide=${slide}` : ""}`;
  const [ready, setReady] = useState("");
  return (
    <div className={cn("relative w-full overflow-hidden bg-ink/5", ready !== src && "media-skeleton", className)} style={{ aspectRatio: RATIO[post.platform] }}>
      <img src={src} alt={slide ? `Slide ${slide + 1}` : post.headline} loading="lazy" ref={(el) => { if (el?.complete && el.naturalWidth && ready !== src) setReady(src); }} onLoad={() => setReady(src)} className={cn("absolute inset-0 size-full object-cover transition-opacity duration-500", ready === src ? "opacity-100" : "opacity-0")} />
    </div>
  );
}

function Face({ brand, size }: { brand: FrameBrand; size: number }) {
  return brand.hasLogo ? (
    <img src="/api/logo" alt="" width={size} height={size} className="shrink-0 rounded-full border border-black/10 bg-white object-contain p-1" style={{ width: size, height: size }} />
  ) : (
    <span className="grid shrink-0 place-items-center rounded-full font-semibold text-white" style={{ width: size, height: size, background: brand.colour }}>{brand.name[0]}</span>
  );
}

function Text({ children, limit, more }: { children: string; limit: number; more: string }) {
  const [open, setOpen] = useState(false);
  const long = children.length > limit;
  return (
    <p className="whitespace-pre-line break-words">
      {open || !long ? children : children.slice(0, limit).replace(/\s+\S*$/, "")}
      {long && !open && <button type="button" className="cursor-pointer text-black/55" onClick={() => setOpen(true)}>… {more}</button>}
    </p>
  );
}

function Slides({ post }: { post: FramePost }) {
  const [i, setI] = useState(0);
  const total = 1 + (post.detail.slides?.length ?? 0);
  if (post.format !== "CAROUSEL" || total === 1) return <Creative post={post} />;
  const arrow = "absolute top-1/2 grid size-9 -translate-y-1/2 cursor-pointer place-items-center rounded-full bg-white text-lg text-black shadow disabled:hidden";
  return (
    <div className="relative">
      <Creative post={post} slide={i} />
      <button type="button" aria-label="Previous slide" className={cn(arrow, "left-2")} disabled={i === 0} onClick={() => setI(i - 1)}>‹</button>
      <button type="button" aria-label="Next slide" className={cn(arrow, "right-2")} disabled={i === total - 1} onClick={() => setI(i + 1)}>›</button>
      <span className="num absolute right-3 top-3 rounded-full bg-black/70 px-2.5 py-0.5 text-xs text-white">{i + 1}/{total}</span>
    </div>
  );
}

const inline = (s: string) => s.split(/(\*\*[^*]+\*\*)/g).map((part, i) => (part.startsWith("**") ? <strong key={i}>{part.slice(2, -2)}</strong> : part));

function Article({ text }: { text: string }) {
  return (
    <div className="space-y-3">
      {text.split(/\n{2,}|\n(?=#|- )/).map((block, i) => {
        const b = block.trim();
        if (/^#{1,4} /.test(b)) return <h4 key={i} className="pt-2 text-lg font-semibold leading-snug">{b.replace(/^#+ /, "")}</h4>;
        if (/^- /.test(b)) return <p key={i} className="pl-4">{inline(b.replace(/^- /, "• "))}</p>;
        return <p key={i} className="whitespace-pre-line">{inline(b)}</p>;
      })}
    </div>
  );
}

/** A post shown the way people will meet it on each channel. */
export function PostFrame({ post, brand }: { post: FramePost; brand: FrameBrand }) {
  const tags = post.detail.hashtags?.join(" ");
  const shell = "w-full overflow-hidden rounded-md border border-black/10 bg-white text-[0.9375rem] leading-[1.45] text-[#191919]";
  const handle = brand.name.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 20);

  if (post.platform === "INSTAGRAM")
    return (
      <div className={cn(shell, "max-w-[26rem]")}>
        <div className="flex items-center gap-2.5 p-3"><Face brand={brand} size={32} /><b className="font-semibold">{handle}</b></div>
        <Slides post={post} />
        <div className="space-y-1 p-3.5">
          <div><b className="font-semibold">{handle}</b></div>
          <Text limit={125} more="more">{post.body}</Text>
          {tags && <p className="text-[#00376b]">{tags}</p>}
        </div>
      </div>
    );
  if (post.platform === "TWITTER")
    return (
      <div className={cn(shell, "flex max-w-[34rem] gap-3 p-4")}>
        <Face brand={brand} size={40} />
        <div className="min-w-0 flex-1">
          <p><b className="font-bold">{brand.name}</b> <span className="text-black/55">@{handle}</span></p>
          <p className="mt-0.5 whitespace-pre-line break-words">{post.body}</p>
          <div className="mt-3 overflow-hidden rounded-2xl border border-black/10"><Slides post={post} /></div>
        </div>
      </div>
    );
  if (post.platform === "EMAIL")
    return (
      <div className={cn(shell, "max-w-[34rem]")}>
        <div className="border-b border-black/10 p-4">
          <p className="text-lg font-semibold leading-snug">{post.detail.subject || post.headline}</p>
          <div className="mt-3 flex items-center gap-2.5"><Face brand={brand} size={34} /><div className="min-w-0"><p className="font-medium">{brand.name}</p><p className="truncate text-sm text-black/55">{post.detail.preheader}</p></div></div>
        </div>
        <Creative post={post} />
        <div className="space-y-4 p-5">
          <p className="text-xl font-semibold leading-tight">{post.headline}</p>
          <p className="whitespace-pre-line">{post.body}</p>
          {post.detail.cta && <span className="inline-block rounded px-4 py-2 font-medium text-white" style={{ background: brand.colour }}>{post.detail.cta}</span>}
        </div>
      </div>
    );
  if (post.platform === "BLOG")
    return (
      <div className={cn(shell, "max-w-[34rem]")}>
        <p className="truncate border-b border-black/10 px-4 py-2 text-sm text-black/55">{brand.site || handle}/blog</p>
        <Creative post={post} />
        <div className="p-5"><p className="mb-4 text-2xl font-semibold leading-tight">{post.headline}</p><Article text={post.body} /></div>
      </div>
    );
  return (
    <div className={cn(shell, "max-w-[32rem]")}>
      <div className="flex items-center gap-2.5 p-4 pb-2"><Face brand={brand} size={44} /><div><p className="font-semibold leading-tight">{brand.name}</p><p className="text-sm text-black/55">Just now</p></div></div>
      <div className="px-4 pb-3"><Text limit={210} more="more">{post.body}</Text>{tags && <p className="text-[#0a66c2]">{tags}</p>}</div>
      <Slides post={post} />
      <p className="flex justify-around border-t border-black/10 py-3 text-sm font-medium text-black/60"><span>Like</span><span>Comment</span><span>{post.platform === "FACEBOOK" ? "Share" : "Repost"}</span></p>
    </div>
  );
}
