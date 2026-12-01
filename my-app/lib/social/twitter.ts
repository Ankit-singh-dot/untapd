import { TwitterApi } from "twitter-api-v2";

const clientId = process.env.TWITTER_CLIENT_ID || "";
const clientSecret = process.env.TWITTER_CLIENT_SECRET || "";

export const getTwitterClient = (accessToken?: string) => {
  if (accessToken) {
    return new TwitterApi(accessToken);
  }
  return new TwitterApi({
    clientId,
    clientSecret,
  });
};

export const getTwitterCallbackUrl = () => {
  const rawUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  const baseUrl = rawUrl.endsWith("/") ? rawUrl.slice(0, -1) : rawUrl;
  return `${baseUrl}/api/auth/callback/twitter`;
};

// Backwards-compatible alias matching user's snippet
export const getCallbackUrl = getTwitterCallbackUrl;

export const generateTwitterAuthUrl = (state: string) => {
  const client = getTwitterClient();

  // Generate OAuth 2.0 Auth Link with PKCE
  const { url, codeVerifier, state: generatedState } = client.generateOAuth2AuthLink(
    getTwitterCallbackUrl(),
    {
      scope: ["tweet.read", "tweet.write", "users.read", "offline.access"],
      state,
    }
  );

  return { url, codeVerifier, state: generatedState };
};

export const exchangeTwitterCode = async (
  code: string,
  codeVerifier: string,
  redirectUri: string
) => {
  const client = getTwitterClient();
  const { client: loggedClient, accessToken, refreshToken, expiresIn } =
    await client.loginWithOAuth2({
      code,
      codeVerifier,
      redirectUri,
    });

  const user = await loggedClient.v2.me();
  return {
    accessToken,
    refreshToken,
    expiresIn,
    user: user.data,
  };
};
