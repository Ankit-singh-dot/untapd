import "server-only";
import type { Post } from "@prisma/client";
import type { PlatformName, PostDetail, PostStats } from "@/lib/types";
import { dayKey, showDay, showTime, timeKey } from "@/lib/time";

export function toView(p: Post, tz: string) {
  return {
    id: p.id,
    platform: p.platform as PlatformName,
    format: p.format as string,
    status: p.status as string,
    headline: p.headline,
    overlay: p.overlay ?? p.headline,
    body: p.bodyText,
    layout: p.layout ?? "band",
    assetId: p.assetId,
    detail: (p.detail ?? {}) as PostDetail,
    v: p.updatedAt.getTime(),
    day: dayKey(p.scheduledFor, tz),
    time: timeKey(p.scheduledFor, tz),
    dayLabel: showDay(p.scheduledFor, tz),
    timeLabel: showTime(p.scheduledFor, tz),
    postedUrl: p.publishedPostUrl,
    postedLabel: p.publishedAt ? `${showDay(p.publishedAt, tz)}, ${showTime(p.publishedAt, tz)}` : null,
    stats: (p.analytics ?? null) as PostStats | null,
    /** Ready to go, but its time has passed and it was not marked as posted. */
    missed: (p.status === "APPROVED" || p.status === "SCHEDULED") && p.scheduledFor.getTime() < Date.now() - 3_600_000,
  };
}
export type PostView = ReturnType<typeof toView>;

