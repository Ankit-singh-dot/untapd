import "server-only";
import { exchangeFacebookCode, fetchFacebookAccess, getFacebookAuthUrl, type AdAccount } from "./facebook";
import { exchangeInstagramCode, fetchInstagramProfile, finishInstagramUnified, getInstagramOAuthUrl, getInstagramUnifiedUrl, instagramUnified } from "./instagram";
import { exchangeLinkedInCode, fetchLinkedInProfile, getLinkedInAuthUrl } from "./linkedin";
import { exchangeTwitterCode, generateTwitterAuthUrl, getTwitterCallbackUrl } from "./twitter";
import { exchangeYouTubeCode, getYouTubeAuthUrl } from "./youtube";

const ENV = { linkedin: "LINKEDIN", instagram: "INSTAGRAM", twitter: "TWITTER", facebook: "FACEBOOK", youtube: "YOUTUBE" } as const;
export type SocialPlatform = keyof typeof ENV;
export const SOCIAL_PLATFORMS = Object.keys(ENV) as SocialPlatform[];

export const isPlatform = (value: string): value is SocialPlatform => value in ENV;
const hasKeys = (prefix: string) => !!process.env[`${prefix}_CLIENT_ID`] && !!process.env[`${prefix}_CLIENT_SECRET`];
/** Instagram with Unified Login uses the Facebook app's keys and its own configuration. */
export const isConfigured = (p: SocialPlatform) => (p === "instagram" && instagramUnified() ? hasKeys("FACEBOOK") : hasKeys(ENV[p]));

export function startOAuth(platform: SocialPlatform, state: string): { url: string; verifier?: string } {
  if (!isConfigured(platform)) throw new Error(`${platform} is not set up`);
  switch (platform) {
    case "linkedin": return { url: getLinkedInAuthUrl(state) };
    case "instagram": return { url: instagramUnified() ? getInstagramUnifiedUrl(state) : getInstagramOAuthUrl(state) };
    case "facebook": return { url: getFacebookAuthUrl(state) };
    case "youtube": return { url: getYouTubeAuthUrl(state) };
    case "twitter": {
      const { url, codeVerifier } = generateTwitterAuthUrl(state);
      return { url, verifier: codeVerifier };
    }
  }
}

const expires = (seconds?: number | null) => (seconds ? new Date(Date.now() + seconds * 1000) : null);

/** What is kept for a Facebook sign-in. Page tokens are sealed; the person's own token sits in refreshToken, for ads. */
export type FacebookDetails = { pages: { id: string; name: string; token: string }[]; adAccounts: AdAccount[]; adAccountId: string | null; allowed: string[] };

/** Thrown when someone signs in to Facebook but allows no Page. */
export class NoPagesError extends Error {}
export { NoInstagramError } from "./instagram";

type Linked = { accountName: string; accessToken: string; refreshToken: string | null; tokenExpiresAt: Date | null; accountId?: string; details?: FacebookDetails };

/** `lock` seals a token to the workspace, for tokens kept inside details. */
export async function finishOAuth(platform: SocialPlatform, code: string, verifier: string, lock: (token: string) => string): Promise<Linked> {
  switch (platform) {
    case "linkedin": {
      const t = await exchangeLinkedInCode(code);
      const p = await fetchLinkedInProfile(t.access_token);
      return { accountName: p.name as string, accessToken: t.access_token as string, refreshToken: (t.refresh_token as string) ?? null, tokenExpiresAt: expires(t.expires_in) };
    }
    case "instagram": {
      if (instagramUnified()) return { ...(await finishInstagramUnified(code)), refreshToken: null };
      const t = await exchangeInstagramCode(code);
      const p = await fetchInstagramProfile(t.access_token);
      return { accountName: `@${p.username}`, accountId: p.user_id ?? p.id, accessToken: t.access_token, refreshToken: null, tokenExpiresAt: expires(t.expires_in) };
    }
    case "facebook": {
      const t = await exchangeFacebookCode(code);
      const { user, pages, adAccounts, allowed } = await fetchFacebookAccess(t.access_token);
      if (!pages.length) throw new NoPagesError(`${user.name} allowed no Facebook Page`);
      const page = pages[0];
      const details: FacebookDetails = {
        pages: pages.map((p) => ({ id: p.id, name: p.name, token: lock(p.access_token) })),
        adAccounts,
        adAccountId: adAccounts.length === 1 ? adAccounts[0].id : null,
        allowed,
      };
      // Long-lived user tokens can report no expiry; Meta's own limit is 60 days.
      return { accountName: page.name, accountId: page.id, accessToken: page.access_token, refreshToken: t.access_token, tokenExpiresAt: expires(t.expires_in ?? 60 * 86_400), details };
    }
    case "twitter": {
      const t = await exchangeTwitterCode(code, verifier, getTwitterCallbackUrl());
      return { accountName: `@${t.user.username}`, accessToken: t.accessToken, refreshToken: t.refreshToken ?? null, tokenExpiresAt: expires(t.expiresIn) };
    }
    case "youtube": {
      const { tokens, channelName } = await exchangeYouTubeCode(code);
      if (!tokens.access_token) throw new Error("Google sent no access token");
      return { accountName: channelName, accessToken: tokens.access_token, refreshToken: tokens.refresh_token ?? null, tokenExpiresAt: tokens.expiry_date ? new Date(tokens.expiry_date) : null };
    }
  }
}
