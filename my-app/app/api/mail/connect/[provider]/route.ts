import { NextResponse, type NextRequest } from "next/server";
import { getWorkspaceId } from "@/lib/auth";
import { isSignIn, startSignIn } from "@/lib/mail/oauth";

export async function GET(request: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
  const back = (q: string) => NextResponse.redirect(new URL(`/app/mail/mailboxes?${q}`, request.url));
  if (!(await getWorkspaceId())) return NextResponse.redirect(new URL("/sign-in", request.url));
  const { provider } = await params;
  if (!isSignIn(provider)) return back("error=unknown");
  try {
    const { url, state, verifier } = startSignIn(provider, request.nextUrl.searchParams.get("email")?.slice(0, 200) || undefined);
    const response = NextResponse.redirect(url);
    response.cookies.set("mail_signin", JSON.stringify({ provider, state, verifier }), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/api/mail", maxAge: 600 });
    return response;
  } catch {
    return back("error=setup");
  }
}
