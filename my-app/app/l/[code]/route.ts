import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(request: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const link = await prisma.trackedLink.findUnique({ where: { code: (await params).code }, select: { id: true, destination: true } });
  if (!link) return new Response("This link does not exist.", { status: 404 });
  const agent = request.headers.get("user-agent") ?? "";
  const prefetch = request.headers.get("purpose") === "prefetch" || request.headers.get("sec-purpose")?.includes("prefetch");
  // Link previews from chat apps and crawlers are not people.
  if (agent && !prefetch && !/bot|crawl|spider|preview|facebookexternalhit|whatsapp|slack|telegram|curl|wget|headless/i.test(agent)) {
    let referrer: string | null = null;
    try {
      referrer = new URL(request.headers.get("referer") ?? "").hostname;
    } catch {}
    await prisma.linkClick.create({ data: { linkId: link.id, referrer, device: /mobi|android|iphone/i.test(agent) ? "Phone" : "Computer" } }).catch(() => {});
  }
  const destination = new URL(link.destination);
  // Our own enquiry form keeps the link, so a lead can be traced back to it.
  if (destination.pathname.startsWith("/f/")) destination.searchParams.set("via", (await params).code);
  const response = NextResponse.redirect(destination, 302);
  response.headers.set("cache-control", "no-store");
  return response;
}
