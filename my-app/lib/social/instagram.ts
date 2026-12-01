export const getInstagramCallbackUrl = () => {
  const rawUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  const baseUrl = rawUrl.endsWith("/") ? rawUrl.slice(0, -1) : rawUrl;
  return `${baseUrl}/api/auth/callback/instagram`;
};

export function getInstagramOAuthUrl(state: string): string {
  const clientId = process.env.INSTAGRAM_CLIENT_ID;
  const redirectUri = getInstagramCallbackUrl();
  const scopes = "instagram_business_basic,instagram_business_content_publish";

  if (!clientId) {
    throw new Error("INSTAGRAM_CLIENT_ID environment variable is missing.");
  }

  return `https://api.instagram.com/oauth/authorize?client_id=${clientId}&redirect_uri=${encodeURIComponent(
    redirectUri
  )}&scope=${encodeURIComponent(scopes)}&response_type=code&state=${encodeURIComponent(state)}&enable_fb_login=0`;
}

export async function exchangeInstagramCode(code: string, redirectUri?: string) {
  const clientId = process.env.INSTAGRAM_CLIENT_ID;
  const clientSecret = process.env.INSTAGRAM_CLIENT_SECRET;
  const callback = redirectUri || getInstagramCallbackUrl();

  if (!clientId || !clientSecret) {
    throw new Error("Instagram environment variables missing.");
  }

  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    grant_type: "authorization_code",
    redirect_uri: callback,
    code: code,
  });

  const response = await fetch("https://api.instagram.com/oauth/access_token", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body,
  });

  if (!response.ok) {
    const text = await response.text();
    console.error("IG Token Error:", text);
    throw new Error(`Failed to exchange token: ${text}`);
  }

  const data = await response.json();
  return data; // Returns { access_token, user_id }
}
