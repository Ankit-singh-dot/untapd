import { prisma } from "@/lib/prisma";
import { leave } from "@/lib/mail/people";

/** One-click unsubscribe, pressed by the mail app itself (RFC 8058). */
export async function POST(_: Request, { params }: { params: Promise<{ token: string }> }) {
  const contact = await prisma.contact.findUnique({ where: { token: (await params).token }, select: { id: true } });
  if (contact) await leave(contact.id, "UNSUBSCRIBED", "Unsubscribed");
  return new Response(null, { status: 200 });
}

/** Some apps open the address instead. Link scanners do too, so opening it must not unsubscribe anyone. */
export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  return Response.redirect(new URL(`/u/${(await params).token}`, request.url));
}
