import { timingSafeEqual } from "node:crypto";
import { tick } from "@/lib/mail/worker";

export const maxDuration = 120;
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const want = Buffer.from(`Bearer ${process.env.CRON_SECRET ?? ""}`);
  const got = Buffer.from(request.headers.get("authorization") ?? "");
  if (!process.env.CRON_SECRET || want.length !== got.length || !timingSafeEqual(want, got)) return new Response(null, { status: 401 });
  return Response.json({ mailboxes: await tick() });
}
