// Instagram API with Instagram Login: the person signs in with their Instagram professional account, no Facebook Page needed.

const IG_GRAPH = `https://graph.instagram.com/${process.env.META_GRAPH_VERSION || "v24.0"}`;

/** Must match the permissions added under the Instagram use case. */
export const INSTAGRAM_SCOPES = [
  "instagram_business_basic",
  "instagram_business_content_publish",
  "instagram_business_manage_comments",
  "instagram_business_manage_insights",
];

export const getInstagramCallbackUrl = () => {
  const rawUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  const baseUrl = rawUrl.endsWith("/") ? rawUrl.slice(0, -1) : rawUrl;
  return `${baseUrl}/api/auth/callback/instagram`;
};

export function getInstagramOAuthUrl(state: string): string {
  const clientId = process.env.INSTAGRAM_CLIENT_ID;
  if (!clientId) throw new Error("INSTAGRAM_CLIENT_ID environment variable is missing.");
  const params = new URLSearchParams({ client_id: clientId, redirect_uri: getInstagramCallbackUrl(), scope: INSTAGRAM_SCOPES.join(","), response_type: "code", state, enable_fb_login: "0", force_reauth: "true" });
  return `https://www.instagram.com/oauth/authorize?${params}`;
}

/** Turns the code into a one-hour token, then swaps it for one that lasts 60 days. */
export async function exchangeInstagramCode(code: string) {
  const clientId = process.env.INSTAGRAM_CLIENT_ID;
  const clientSecret = process.env.INSTAGRAM_CLIENT_SECRET;
  if (!clientId || !clientSecret) throw new Error("Instagram environment variables missing.");

  const body = new URLSearchParams({ client_id: clientId, client_secret: clientSecret, grant_type: "authorization_code", redirect_uri: getInstagramCallbackUrl(), code: code.replace(/#_$/, "") });
  const res = await fetch("https://api.instagram.com/oauth/access_token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body });
  if (!res.ok) throw new Error(`Failed to exchange Instagram code: ${await res.text()}`);
  // Instagram has answered both flat and wrapped in data[], depending on version.
  const raw = (await res.json()) as { access_token?: string; data?: { access_token: string }[] };
  const short = raw.access_token ?? raw.data?.[0]?.access_token;
  if (!short) throw new Error("Instagram sent no access token");

  const long = new URL("https://graph.instagram.com/access_token");
  long.search = new URLSearchParams({ grant_type: "ig_exchange_token", client_secret: clientSecret, access_token: short }).toString();
  const swap = await fetch(long);
  if (!swap.ok) throw new Error(`Failed to get a lasting Instagram token: ${await swap.text()}`);
  return (await swap.json()) as { access_token: string; expires_in: number };
}

/** A lasting token can be renewed for another 60 days once it is a day old, as long as it has not run out. */
export async function refreshInstagramToken(token: string) {
  const url = new URL("https://graph.instagram.com/refresh_access_token");
  url.search = new URLSearchParams({ grant_type: "ig_refresh_token", access_token: token }).toString();
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to renew Instagram token: ${await res.text()}`);
  return (await res.json()) as { access_token: string; expires_in: number };
}

export type InstagramProfile = { id: string; user_id?: string; username: string; name?: string; account_type?: string };

export async function fetchInstagramProfile(token: string) {
  const url = new URL(`${IG_GRAPH}/me`);
  url.search = new URLSearchParams({ fields: "id,user_id,username,name,account_type", access_token: token }).toString();
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to read the Instagram account: ${await res.text()}`);
  return (await res.json()) as InstagramProfile;
}
