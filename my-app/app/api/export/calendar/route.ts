import { getWorkspaceId } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PLATFORM_LABEL } from "@/lib/types";

const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const escape = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
// Calendar files allow 75 bytes a line; continuation lines start with a space.
const fold = (line: string) => line.match(/.{1,60}/gu)?.join("\r\n ") ?? line;

export async function GET() {
  const workspaceId = await getWorkspaceId();
  if (!workspaceId) return new Response(null, { status: 401 });
  const posts = await prisma.post.findMany({ where: { workspaceId, status: { notIn: ["PUBLISHED", "FAILED"] } }, orderBy: { scheduledFor: "asc" } });
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Untapd//Calendar//EN",
    ...posts.flatMap((p) => ["BEGIN:VEVENT", `UID:${p.id}@untapd`, `DTSTAMP:${stamp(p.updatedAt)}`, `DTSTART:${stamp(p.scheduledFor)}`, "DURATION:PT15M", `SUMMARY:${escape(`Post to ${PLATFORM_LABEL[p.platform]}: ${p.headline}`)}`, `DESCRIPTION:${escape(p.bodyText)}`, "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:Time to post", "TRIGGER:-PT10M", "END:VALARM", "END:VEVENT"]),
    "END:VCALENDAR"].map(fold);
  return new Response(lines.join("\r\n"), { headers: { "content-type": "text/calendar; charset=utf-8", "content-disposition": 'attachment; filename="content-calendar.ics"' } });
}
