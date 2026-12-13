/** Meta retires each Graph API version about two years after release. Set META_GRAPH_VERSION to move without a code change. */
export const GRAPH_VERSION = process.env.META_GRAPH_VERSION || "v24.0";
const GRAPH = `https://graph.facebook.com/${GRAPH_VERSION}`;

/**
 * Everything the app asks for: posting to the Page, its comments and numbers, and running ads.
 * Meta refuses the whole sign-in if one of these is not offered to the app. Business apps do not offer
 * pages_read_user_content, read_insights or pages_manage_ads: Page numbers come with pages_read_engagement.
 */
export const FACEBOOK_SCOPES = [
  "public_profile",
  "pages_show_list",
  "pages_manage_posts",
  "pages_read_engagement",
  "pages_manage_engagement",
  "ads_management",
  "ads_read",
  "business_management",
];

export const getFacebookCallbackUrl = () => {
  const rawUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  const baseUrl = rawUrl.endsWith("/") ? rawUrl.slice(0, -1) : rawUrl;
  return `${baseUrl}/api/auth/callback/facebook`;
};

export const getFacebookAuthUrl = (state: string) => {
  const clientId = process.env.FACEBOOK_CLIENT_ID;
  if (!clientId) throw new Error("FACEBOOK_CLIENT_ID is not configured");
  const params = new URLSearchParams({ client_id: clientId, redirect_uri: getFacebookCallbackUrl(), state, response_type: "code" });
  // Business apps sign in with "Facebook Login for Business": a saved configuration names the permissions.
  const configId = process.env.FACEBOOK_CONFIG_ID;
  if (configId) {
    // The same shape as the login link Meta makes for a configuration. auth_type does not go with config_id: Meta shows only "Sorry, something went wrong".
    params.set("config_id", configId);
    params.set("override_default_response_type", "true");
  } else {
    // No auth_type=rerequest: it brings back permissions asked for in earlier sign-ins, and one Meta no longer offers fails the whole sign-in.
    params.set("scope", FACEBOOK_SCOPES.join(","));
  }
  return `https://www.facebook.com/${GRAPH_VERSION}/dialog/oauth?${params}`;
};

/** Thrown when Meta no longer accepts the saved sign-in, so the person has to connect again. */
export class MetaAuthError extends Error {}

/** Thrown when the sign-in works but Meta has not allowed this action, such as posting without pages_manage_posts. */
export class MetaAccessError extends Error {}

/** One Graph API call, to graph.facebook.com unless `path` is a full address. Meta's own message is kept, because it names the missing permission. */
export async function graph<T>(path: string, token: string, init: RequestInit & { query?: Record<string, string> } = {}): Promise<T> {
  const url = new URL(/^https:/.test(path) ? path : `${GRAPH}/${path.replace(/^\//, "")}`);
  for (const [k, v] of Object.entries(init.query ?? {})) url.searchParams.set(k, v);
  const res = await fetch(url, { ...init, headers: { Authorization: `Bearer ${token}`, ...init.headers } });
  const body = (await res.json().catch(() => ({}))) as { error?: { message?: string; code?: number } } & T;
  if (!res.ok || body.error) {
    const message = body.error?.message ?? `Meta answered ${res.status}`;
    // 190 is an expired or revoked token; 102 is a session that ended.
    if (body.error?.code === 190 || body.error?.code === 102) throw new MetaAuthError(message);
    // 10 and 200-299 are permissions the sign-in does not carry.
    const code = body.error?.code ?? 0;
    if (code === 10 || (code >= 200 && code < 300)) throw new MetaAccessError(message);
    throw new Error(message);
  }
  return body;
}

/** Turns the code into a user token, then swaps it for one that lasts about 60 days. */
export const exchangeFacebookCode = async (code: string) => {
  const clientId = process.env.FACEBOOK_CLIENT_ID;
  const clientSecret = process.env.FACEBOOK_CLIENT_SECRET;
  if (!clientId || !clientSecret) throw new Error("Facebook client credentials are not configured");

  const short = new URL(`${GRAPH}/oauth/access_token`);
  short.search = new URLSearchParams({ client_id: clientId, client_secret: clientSecret, redirect_uri: getFacebookCallbackUrl(), code }).toString();
  const first = await fetch(short);
  if (!first.ok) throw new Error(`Failed to exchange Facebook code: ${await first.text()}`);
  const { access_token } = (await first.json()) as { access_token: string };

  const long = new URL(`${GRAPH}/oauth/access_token`);
  long.search = new URLSearchParams({ grant_type: "fb_exchange_token", client_id: clientId, client_secret: clientSecret, fb_exchange_token: access_token }).toString();
  const second = await fetch(long);
  // Business tokens from a configuration cannot be swapped, and already last; keep the first one.
  if (!second.ok) {
    console.warn("Facebook kept the first token:", await second.text());
    return { access_token };
  }
  return (await second.json()) as { access_token: string; expires_in?: number };
};

export type FacebookPage = { id: string; name: string; access_token: string; tasks?: string[] };
export type AdAccount = { id: string; name: string; currency: string; account_status: number };

/**
 * The Pages and ad accounts this person allowed. Page tokens made from a lasting user token do not expire,
 * so posting keeps working; ads use the user token, which lasts about 60 days.
 */
export async function fetchFacebookAccess(userToken: string) {
  const me = await graph<{ id: string; name: string }>("me", userToken, { query: { fields: "id,name" } });
  const pages = await graph<{ data: FacebookPage[] }>("me/accounts", userToken, { query: { fields: "id,name,access_token,tasks", limit: "100" } });
  const granted = await graph<{ data: { permission: string; status: string }[] }>("me/permissions", userToken);
  const allowed = granted.data.filter((p) => p.status === "granted").map((p) => p.permission);
  // Without ads permission Meta refuses this call; the Page still connects.
  const ads = allowed.includes("ads_read") || allowed.includes("ads_management")
    ? await graph<{ data: AdAccount[] }>("me/adaccounts", userToken, { query: { fields: "id,name,currency,account_status", limit: "100" } }).catch(() => ({ data: [] }))
    : { data: [] };
  return { user: me, pages: pages.data, adAccounts: ads.data, allowed };
}
