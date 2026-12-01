import "server-only";
import type { Post } from "@prisma/client";
import type { PlatformName, PostDetail } from "@/lib/types";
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
  };
}
export type PostView = ReturnType<typeof toView>;

