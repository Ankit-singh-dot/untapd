export const getLinkedInCallbackUrl = () => {
  const rawUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  const baseUrl = rawUrl.endsWith("/") ? rawUrl.slice(0, -1) : rawUrl;
  return `${baseUrl}/api/auth/callback/linkedin`;
};

export const getLinkedInAuthUrl = (state: string) => {
  const clientId = process.env.LINKEDIN_CLIENT_ID;
  if (!clientId) throw new Error("LINKEDIN_CLIENT_ID is not configured");

  // Post numbers need the Community Management API. Asking for it before LinkedIn grants it makes sign-in fail, so it is switched on by setting.
  const scopes = encodeURIComponent(`openid profile email w_member_social${linkedInStatsEnabled() ? " r_member_postAnalytics" : ""}`);
  const callbackUrl = encodeURIComponent(getLinkedInCallbackUrl());

  // enable_extended_login shows "Continue with Google" and Apple on LinkedIn's sign-in page, for members who have no LinkedIn password.
  return `https://www.linkedin.com/oauth/v2/authorization?response_type=code&client_id=${clientId}&redirect_uri=${callbackUrl}&state=${encodeURIComponent(state)}&scope=${scopes}&enable_extended_login=true`;
};

/**
 * Exchange the authorization code mapping to access tokens
 */
export const exchangeLinkedInCode = async (code: string) => {
  const clientId = process.env.LINKEDIN_CLIENT_ID;
  const clientSecret = process.env.LINKEDIN_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    throw new Error("LINKEDIN_CLIENT_ID or LINKEDIN_CLIENT_SECRET is missing");
  }

  const params = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: getLinkedInCallbackUrl(),
    client_id: clientId,
    client_secret: clientSecret,
  });

  const res = await fetch("https://www.linkedin.com/oauth/v2/accessToken", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: params.toString(),
  });

  if (!res.ok) {
    const errorText = await res.text();
    console.error("LinkedIn Token Error:", errorText);
    throw new Error(`Failed to exchange LinkedIn code: ${errorText}`);
  }
  return await res.json(); // { access_token, expires_in, refresh_token... }
};

/**
 * Fetch the authenticated user's standard LinkedIn Profile via OpenID Connect
 */
export const fetchLinkedInProfile = async (accessToken: string) => {
  const res = await fetch("https://api.linkedin.com/v2/userinfo", {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!res.ok) throw new Error("Failed to fetch LinkedIn profile");
  return await res.json(); // { sub, name, given_name, family_name, picture, email }
};

// ---- Posting (Share on LinkedIn, scope w_member_social) ----

/** LinkedIn retires each monthly version about a year after release. */
const API_VERSION = process.env.LINKEDIN_API_VERSION || "202609";

/** Thrown when LinkedIn no longer accepts the saved sign-in, so the person has to connect again. */
export class LinkedInAuthError extends Error {}
/** Thrown when the sign-in works but this app has not been given that permission. */
export class LinkedInAccessError extends Error {}

export const linkedInStatsEnabled = () => process.env.LINKEDIN_POST_ANALYTICS === "on";

async function rest(token: string, path: string, init: RequestInit = {}) {
  const res = await fetch(`https://api.linkedin.com/rest/${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, "LinkedIn-Version": API_VERSION, "X-Restli-Protocol-Version": "2.0.0", "Content-Type": "application/json", ...init.headers },
  });
  if (res.status === 401) throw new LinkedInAuthError("LinkedIn signed us out");
  if (res.status === 403) throw new LinkedInAccessError("LinkedIn has not given this app that permission");
  if (!res.ok) {
    const detail = await res.text();
    console.error(`LinkedIn ${path} failed:`, res.status, detail);
    throw new Error(`LinkedIn refused the post (${res.status}). Try again, or post it yourself.`);
  }
  return res;
}

/** Text goes to LinkedIn in its "little text" format: reserved characters are escaped, hashtags kept as hashtags. */
export function toLittleText(text: string) {
  const escape = (s: string) => s.replace(/[\\|{}@[\]()<>#*_~]/g, "\\$&");
  return text
    .split(/(#[\p{L}\p{N}_]+)/u)
    .map((part) => (/^#[\p{L}\p{N}_]+$/u.test(part) ? `{hashtag|\\#|${part.slice(1)}}` : escape(part)))
    .join("");
}

async function uploadImage(token: string, owner: string, png: Buffer) {
  const init = await rest(token, "images?action=initializeUpload", { method: "POST", body: JSON.stringify({ initializeUploadRequest: { owner } }) });
  const { value } = (await init.json()) as { value: { uploadUrl: string; image: string } };
  const put = await fetch(value.uploadUrl, { method: "PUT", headers: { Authorization: `Bearer ${token}`, "Content-Type": "image/png" }, body: new Uint8Array(png) });
  if (put.status === 401) throw new LinkedInAuthError("LinkedIn signed us out");
  if (!put.ok) throw new Error(`LinkedIn did not take the picture (${put.status}). Try again.`);
  return value.image;
}

/** Posts to the member's own feed as them, publicly. One picture, or several as a multi-image post. Returns the post's link. */
export async function postToLinkedIn(token: string, { text, images, alt }: { text: string; images: Buffer[]; alt: string }) {
  const profile = await fetch("https://api.linkedin.com/v2/userinfo", { headers: { Authorization: `Bearer ${token}` } });
  if (profile.status === 401) throw new LinkedInAuthError("LinkedIn signed us out");
  if (!profile.ok) throw new Error("Could not read your LinkedIn profile. Try again.");
  const author = `urn:li:person:${((await profile.json()) as { sub: string }).sub}`;

  const ids: string[] = [];
  for (const png of images) ids.push(await uploadImage(token, author, png));
  const altText = alt.slice(0, 4000);
  const content = ids.length > 1 ? { multiImage: { images: ids.map((id) => ({ id, altText })) } } : ids.length ? { media: { id: ids[0], altText } } : undefined;

  const res = await rest(token, "posts", {
    method: "POST",
    body: JSON.stringify({
      author,
      commentary: toLittleText(text.slice(0, 3000)),
      visibility: "PUBLIC",
      distribution: { feedDistribution: "MAIN_FEED", targetEntities: [], thirdPartyDistributionChannels: [] },
      ...(content && { content }),
      lifecycleState: "PUBLISHED",
      isReshareDisabledByAuthor: false,
    }),
  });
  const urn = res.headers.get("x-restli-id");
  return urn ? `https://www.linkedin.com/feed/update/${urn}/` : null;
}

// ---- Post numbers (Community Management API, scope r_member_postAnalytics) ----

/** The post's URN from the link saved when it was posted, e.g. .../feed/update/urn:li:share:123/ */
export function linkedInUrn(url: string | null | undefined) {
  return url?.match(/urn:li:(share|ugcPost):\d+/)?.[0] ?? null;
}

const METRICS = { views: "IMPRESSION", reach: "MEMBERS_REACHED", likes: "REACTION", comments: "COMMENT", reposts: "RESHARE" } as const;

/** Lifetime totals for one of the member's own posts. A number LinkedIn cannot give is left out rather than shown as zero. */
export async function fetchLinkedInStats(token: string, urn: string) {
  const entity = `(${urn.includes(":ugcPost:") ? "ugc" : "share"}:${encodeURIComponent(urn)})`;
  const pairs = await Promise.all(
    Object.entries(METRICS).map(async ([key, type]) => {
      try {
        const res = await rest(token, `memberCreatorPostAnalytics?q=entity&entity=${entity}&queryType=${type}&aggregation=TOTAL`);
        const body = (await res.json()) as { elements?: { count?: number }[] };
        const count = body.elements?.reduce((sum, e) => sum + (e.count ?? 0), 0);
        return [key, count] as const;
      } catch (error) {
        if (error instanceof LinkedInAuthError || error instanceof LinkedInAccessError) throw error;
        return [key, undefined] as const;
      }
    }),
  );
  return Object.fromEntries(pairs.filter(([, v]) => typeof v === "number")) as Partial<Record<keyof typeof METRICS, number>>;
}
