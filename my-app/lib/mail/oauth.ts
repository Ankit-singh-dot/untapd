import "server-only";
import { createHash, randomBytes } from "node:crypto";
import type { Mailbox } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ownerKey } from "@/lib/mail/connect";
import { open, seal } from "@/lib/mail/vault";

export type SignIn = "google" | "microsoft";
export const isSignIn = (v: string): v is SignIn => v === "google" || v === "microsoft";

/** The sign-in was withdrawn or expired, so only its owner can fix it. */
export class SignInLost extends Error {}

const SETUP = {
  google: {
    id: "GOOGLE_MAIL_CLIENT_ID", secret: "GOOGLE_MAIL_CLIENT_SECRET", read: "GOOGLE_MAIL_READ",
    authorize: "https://accounts.google.com/o/oauth2/v2/auth", token: "https://oauth2.googleapis.com/token",
    // Reading Gmail is a restricted permission that needs Google's yearly security review, so it is off unless turned on.
    scopes: (read: boolean) => ["openid", "email", "https://www.googleapis.com/auth/gmail.send", ...(read ? ["https://www.googleapis.com/auth/gmail.readonly"] : [])],
    extra: { access_type: "offline", prompt: "consent" } as Record<string, string>,
  },
  microsoft: {
    id: "MICROSOFT_MAIL_CLIENT_ID", secret: "MICROSOFT_MAIL_CLIENT_SECRET", read: "MICROSOFT_MAIL_READ",
    authorize: "https://login.microsoftonline.com/common/oauth2/v2.0/authorize", token: "https://login.microsoftonline.com/common/oauth2/v2.0/token",
    scopes: (read: boolean) => ["openid", "email", "offline_access", "User.Read", "Mail.Send", ...(read ? ["Mail.Read"] : [])],
    extra: { prompt: "select_account" } as Record<string, string>,
  },
};

export const signInReady = (p: SignIn) => !!process.env[SETUP[p].id] && !!process.env[SETUP[p].secret];
export const wantsRead = (p: SignIn) => process.env[SETUP[p].read] === "on";
const back = (p: SignIn) => `${(process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "")}/api/mail/callback/${p}`;

export function startSignIn(p: SignIn, hint?: string) {
  const s = SETUP[p];
  if (!signInReady(p)) throw new Error("not set up");
  const state = randomBytes(24).toString("base64url");
  const verifier = randomBytes(48).toString("base64url");
  const url = new URL(s.authorize);
  url.search = new URLSearchParams({
    client_id: process.env[s.id]!, redirect_uri: back(p), response_type: "code", scope: s.scopes(wantsRead(p)).join(" "), state,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256",
    ...s.extra, ...(hint ? { login_hint: hint } : {}),
  }).toString();
  return { url: url.href, state, verifier };
}

interface Tokens { access_token: string; refresh_token?: string; expires_in: number; scope?: string; error?: string; error_description?: string }

async function tokens(p: SignIn, body: Record<string, string>): Promise<Tokens> {
  const s = SETUP[p];
  const res = await fetch(s.token, {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, signal: AbortSignal.timeout(15_000),
    body: new URLSearchParams({ client_id: process.env[s.id] ?? "", client_secret: process.env[s.secret] ?? "", ...body }).toString(),
  });
  const json = (await res.json().catch(() => ({}))) as Tokens;
  if (res.ok && json.access_token) return json;
  if (/invalid_grant|interaction_required|consent_required/.test(json.error ?? "")) throw new SignInLost("The sign-in has ended. Connect this mailbox again.");
  throw new Error(`The sign-in service answered ${res.status}`);
}

export async function finishSignIn(p: SignIn, code: string, verifier: string) {
  const t = await tokens(p, { grant_type: "authorization_code", code, redirect_uri: back(p), code_verifier: verifier });
  if (!t.refresh_token) throw new Error("No lasting permission was given");
  const granted = (t.scope ?? "").toLowerCase();
  if (!/gmail\.send|mail\.send/.test(granted)) throw new Error("Permission to send was not ticked");
  const who = await fetch(p === "google" ? "https://openidconnect.googleapis.com/v1/userinfo" : "https://graph.microsoft.com/v1.0/me?$select=mail,userPrincipalName,displayName", { headers: { authorization: `Bearer ${t.access_token}` }, signal: AbortSignal.timeout(15_000) }).then((r) => r.json());
  const email = String(p === "google" ? who.email : (who.mail ?? who.userPrincipalName ?? "")).toLowerCase();
  if (!email.includes("@")) throw new Error("We could not tell which address that was");
  return { email, name: String(who.displayName ?? ""), refresh: t.refresh_token, access: t.access_token, until: new Date(Date.now() + (t.expires_in - 120) * 1000), reads: /gmail\.readonly|mail\.read\b/.test(granted) };
}

/** A usable access token, refreshed when it is close to running out. */
export async function accessFor(box: Mailbox): Promise<string> {
  const key = ownerKey(box);
  if (box.accessToken && box.accessUntil && box.accessUntil > new Date()) return open(box.accessToken, key);
  const t = await tokens(box.kind as SignIn, { grant_type: "refresh_token", refresh_token: open(box.secret, key) });
  await prisma.mailbox.update({
    where: { id: box.id },
    data: { accessToken: seal(t.access_token, key), accessUntil: new Date(Date.now() + (t.expires_in - 120) * 1000), ...(t.refresh_token ? { secret: seal(t.refresh_token, key) } : {}) },
  });
  return t.access_token;
}
