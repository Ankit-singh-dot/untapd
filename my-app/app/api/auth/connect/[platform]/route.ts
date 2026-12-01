import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { getWorkspaceId } from "@/lib/auth";
import { isPlatform, startOAuth } from "@/lib/social";

export async function GET(request: NextRequest, { params }: { params: Promise<{ platform: string }> }) {
  const back = (query: string) => NextResponse.redirect(new URL(`/app/integrations?${query}`, request.url));
  if (!(await getWorkspaceId())) return NextResponse.redirect(new URL("/sign-in", request.url));
  const { platform } = await params;
  if (!isPlatform(platform)) return back("error=unknown");
  const state = randomBytes(24).toString("base64url");
  try {
    const { url, verifier } = startOAuth(platform, state);
    const response = NextResponse.redirect(url);
    // The callback only trusts a reply carrying this exact value, in the browser that asked for it.
    response.cookies.set("oauth", JSON.stringify({ platform, state, verifier }), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/api/auth", maxAge: 600 });
    return response;
  } catch {
    return back(`error=setup&platform=${platform}`);
  }
}
