import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { getWorkspaceId } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { toJson } from "@/lib/json";
import { ownerKey } from "@/lib/mail/connect";
import { checkDomain, isFreeMail } from "@/lib/mail/domain";
import { finishSignIn, isSignIn } from "@/lib/mail/oauth";
import { provider as details } from "@/lib/mail/providers";
import { seal } from "@/lib/mail/vault";
import { getTimeZone } from "@/lib/time";

export async function GET(request: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  const done = (q: string) => {
    const r = NextResponse.redirect(new URL(`/app/mail/mailboxes?${q}`, request.url));
    r.cookies.set("mail_signin", "", { path: "/api/mail", maxAge: 0 });
    return r;
  };
  const workspaceId = await getWorkspaceId();
  if (!workspaceId) return NextResponse.redirect(new URL("/sign-in", request.url));
  if (!isSignIn(provider)) return done("error=unknown");
  let saved: { provider?: string; state?: string; verifier?: string } = {};
  try {
    saved = JSON.parse(request.cookies.get("mail_signin")?.value ?? "{}");
  } catch {}
  const q = request.nextUrl.searchParams;
  const state = Buffer.from(q.get("state") ?? "");
  const want = Buffer.from(saved.state ?? "");
  if (q.get("error")) return done(/admin|consent/i.test(q.get("error_description") ?? "") ? "error=admin" : "error=declined");
  if (saved.provider !== provider || !want.length || want.length !== state.length || !timingSafeEqual(want, state)) return done("error=expired");
  try {
    const a = await finishSignIn(provider, q.get("code") ?? "", saved.verifier ?? "");
    const key = ownerKey({ workspaceId, email: a.email });
    if ((await prisma.mailbox.count({ where: { workspaceId, email: { not: a.email } } })) >= 5) return done("error=limit");
    const w = await prisma.workspace.findUniqueOrThrow({ where: { id: workspaceId }, select: { name: true } });
    const data = {
      kind: provider, provider, readsReplies: a.reads, secret: seal(a.refresh, key), accessToken: seal(a.access, key), accessUntil: a.until, username: a.email,
      smtpHost: "", smtpPort: 0, imapHost: null, status: "ok", statusNote: null, timeZone: await getTimeZone(), health: toJson(await checkDomain(a.email, provider)),
      dailyCap: isFreeMail(a.email) ? 40 : details(provider).cap,
    };
    await prisma.mailbox.upsert({ where: { workspaceId_email: { workspaceId, email: a.email } }, create: { workspaceId, email: a.email, fromName: a.name || w.name, signature: a.name || w.name, ...data }, update: { ...data, lastSyncAt: null } });
    return done("connected=1");
  } catch (error) {
    console.error("Mail sign-in:", error instanceof Error ? error.message : error);
    return done("error=failed");
  }
}
