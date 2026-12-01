import { getWorkspaceId } from "@/lib/auth";
import { csvResponse } from "@/lib/csv";
import { prisma } from "@/lib/prisma";
import { PLATFORM_LABEL, type PostDetail } from "@/lib/types";
import { dayKey, getTimeZone, timeKey } from "@/lib/time";

export async function GET() {
  const workspaceId = await getWorkspaceId();
  if (!workspaceId) return new Response(null, { status: 401 });
  const tz = await getTimeZone();
  const posts = await prisma.post.findMany({ where: { workspaceId }, orderBy: { scheduledFor: "asc" } });
  return csvResponse("posts.csv", [
    ["Date", "Time", "Channel", "Status", "Headline", "Text", "Hashtags"],
    ...posts.map((p) => [dayKey(p.scheduledFor, tz), timeKey(p.scheduledFor, tz), PLATFORM_LABEL[p.platform], p.status, p.headline, p.bodyText, ((p.detail as PostDetail | null)?.hashtags ?? []).join(" ")]),
  ]);
}
