export const getLinkedInCallbackUrl = () => {
  const rawUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  const baseUrl = rawUrl.endsWith("/") ? rawUrl.slice(0, -1) : rawUrl;
  return `${baseUrl}/api/auth/callback/linkedin`;
};

export const getLinkedInAuthUrl = (state: string) => {
  const clientId = process.env.LINKEDIN_CLIENT_ID;
  if (!clientId) throw new Error("LINKEDIN_CLIENT_ID is not configured");

  // Modern LinkedIn scopes for Community Management & OpenID
  const scopes = encodeURIComponent("openid profile email w_member_social");
  const callbackUrl = encodeURIComponent(getLinkedInCallbackUrl());

  return `https://www.linkedin.com/oauth/v2/authorization?response_type=code&client_id=${clientId}&redirect_uri=${callbackUrl}&state=${encodeURIComponent(state)}&scope=${scopes}`;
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
