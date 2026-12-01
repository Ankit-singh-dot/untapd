export const getFacebookCallbackUrl = () => {
  const rawUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  const baseUrl = rawUrl.endsWith("/") ? rawUrl.slice(0, -1) : rawUrl;
  return `${baseUrl}/api/auth/callback/facebook`;
};

export const getFacebookAuthUrl = (state: string) => {
  const clientId = process.env.FACEBOOK_CLIENT_ID;
  if (!clientId) throw new Error("FACEBOOK_CLIENT_ID is not configured");

  // Facebook requires explicit Page modification tracking scopes
  const scopes = encodeURIComponent(
    "public_profile,pages_show_list,pages_manage_posts,pages_read_engagement"
  );
  const callbackUrl = encodeURIComponent(getFacebookCallbackUrl());


  // Force re-authorization to definitively acquire page selections
  return `https://www.facebook.com/v19.0/dialog/oauth?client_id=${clientId}&redirect_uri=${callbackUrl}&state=${encodeURIComponent(state)}&scope=${scopes}`;
};

/**
 * Exchange the authorization code mapping to access tokens
 */
export const exchangeFacebookCode = async (code: string) => {
  const clientId = process.env.FACEBOOK_CLIENT_ID;
  const clientSecret = process.env.FACEBOOK_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    throw new Error("Facebook client credentials are not configured");
  }

  const url = `https://graph.facebook.com/v19.0/oauth/access_token?client_id=${clientId}&redirect_uri=${encodeURIComponent(
    getFacebookCallbackUrl()
  )}&client_secret=${clientSecret}&code=${code}`;

  const res = await fetch(url, { method: "GET" });

  if (!res.ok) {
    const errorText = await res.text();
    console.error("Facebook token exchange error:", errorText);
    throw new Error(`Failed to exchange Facebook code: ${errorText}`);
  }
  return await res.json(); // { access_token, token_type, expires_in }
};

/**
 * Fetch the authenticated user's Facebook account data and Page tokens
 * Facebook fundamentally requires 'Page Tokens' rather than 'User Tokens' for any automated Post generation
 */
export const fetchFacebookPages = async (userAccessToken: string) => {
  // First, fetch the user's primary name and ID
  const meRes = await fetch(
    `https://graph.facebook.com/v19.0/me?fields=id,name,picture&access_token=${userAccessToken}`
  );
  if (!meRes.ok) throw new Error("Failed to fetch primary Facebook user");
  const meProfile = await meRes.json();

  // Second, fetch ALL pages this user manages
  const pagesRes = await fetch(
    `https://graph.facebook.com/v19.0/me/accounts?fields=id,name,access_token,category,tasks&access_token=${userAccessToken}`
  );
  if (!pagesRes.ok) throw new Error("Failed to fetch user's Facebook Pages");
  const pagesData = await pagesRes.json();

  return {
    userProfile: meProfile,
    pages: pagesData.data || [],
  };
};
