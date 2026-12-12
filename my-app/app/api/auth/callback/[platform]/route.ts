import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { getWorkspaceId } from "@/lib/auth";
import { toJson } from "@/lib/json";
import { prisma } from "@/lib/prisma";
import { seal } from "@/lib/mail/vault";
import { finishOAuth, isPlatform, NoInstagramError, NoPagesError } from "@/lib/social";

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export async function GET(request: NextRequest, { params }: { params: Promise<{ platform: string }> }) {
  const { platform } = await params;
  const done = (query: string) => {
    const response = NextResponse.redirect(new URL(`/app/integrations?${query}`, request.url));
    response.cookies.set("oauth", "", { path: "/api/auth", maxAge: 0 });
    return response;
  };
  const workspaceId = await getWorkspaceId();
  if (!workspaceId) return NextResponse.redirect(new URL("/sign-in", request.url));
  if (!isPlatform(platform)) return done("error=unknown");

  let saved: { platform?: string; state?: string; verifier?: string } = {};
  try {
    saved = JSON.parse(request.cookies.get("oauth")?.value ?? "{}");
  } catch {}
  const query = request.nextUrl.searchParams;
  const code = query.get("code");
  if (query.get("error") || !code) return done(`error=declined&platform=${platform}`);
  if (saved.platform !== platform || !saved.state || !same(saved.state, query.get("state") ?? "")) return done(`error=expired&platform=${platform}`);

  // Checked before LinkedIn is asked, so a missing key is named instead of reported as a refusal.
  if (Buffer.from(process.env.MAIL_SECRET ?? "", "base64").length !== 32) {
    console.error(`${platform} connection failed: MAIL_SECRET is missing or is not 32 bytes in base64`);
    return done(`error=secret&platform=${platform}`);
  }

  try {
    const account = await finishOAuth(platform, code, saved.verifier ?? "", (token) => seal(token, workspaceId));
    const key = platform.toUpperCase() as "LINKEDIN" | "INSTAGRAM" | "TWITTER" | "FACEBOOK" | "YOUTUBE";
    // Tokens are stored sealed to this workspace, like mailbox passwords.
    const data = { ...account, details: account.details ? toJson(account.details) : undefined, accessToken: seal(account.accessToken, workspaceId), refreshToken: account.refreshToken ? seal(account.refreshToken, workspaceId) : null, isConnected: true };
    await prisma.integration.upsert({ where: { workspaceId_platform: { workspaceId, platform: key } }, create: { workspaceId, platform: key, ...data }, update: data });
    return done(`connected=${platform}`);
  } catch (error) {
    if (error instanceof NoPagesError) return done(`error=nopages&platform=${platform}`);
    if (error instanceof NoInstagramError) return done(`error=noinstagram&platform=${platform}`);
    console.error(`${platform} connection failed:`, error instanceof Error ? error.message : error);
    return done(`error=failed&platform=${platform}`);
  }
}
