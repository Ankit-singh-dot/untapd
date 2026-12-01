import { google } from "googleapis";

const clientId = process.env.YOUTUBE_CLIENT_ID || "";
const clientSecret = process.env.YOUTUBE_CLIENT_SECRET || "";

export const getYouTubeCallbackUrl = () => {
  const rawUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  const baseUrl = rawUrl.endsWith("/") ? rawUrl.slice(0, -1) : rawUrl;
  return `${baseUrl}/api/auth/callback/youtube`;
};

export const getGoogleOAuthClient = () => {
  return new google.auth.OAuth2(
    clientId,
    clientSecret,
    getYouTubeCallbackUrl()
  );
};

export const getYouTubeClient = (
  accessToken: string,
  refreshToken?: string | null
) => {
  const auth = getGoogleOAuthClient();
  auth.setCredentials({
    access_token: accessToken,
    refresh_token: refreshToken || undefined,
  });
  return google.youtube({ version: "v3", auth });
};

export const getYouTubeAuthUrl = (state: string) => {
  const oauth2Client = getGoogleOAuthClient();

  const scopes = [
    "https://www.googleapis.com/auth/youtube.readonly",
    "https://www.googleapis.com/auth/youtube.upload",
    "https://www.googleapis.com/auth/userinfo.profile",
    "https://www.googleapis.com/auth/userinfo.email",
  ];

  return oauth2Client.generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    scope: scopes,
    state,
  });
};

export const exchangeYouTubeCode = async (code: string) => {
  const oauth2Client = getGoogleOAuthClient();
  const { tokens } = await oauth2Client.getToken(code);
  oauth2Client.setCredentials(tokens);

  // Fetch YouTube Channel Information
  const youtube = google.youtube({ version: "v3", auth: oauth2Client });
  const channelRes = await youtube.channels.list({
    part: ["snippet", "contentDetails", "statistics"],
    mine: true,
  });

  const channel = channelRes.data.items?.[0];

  return {
    tokens,
    channelName: channel?.snippet?.title || "YouTube Channel",
    channelId: channel?.id || "",
    avatarUrl: channel?.snippet?.thumbnails?.default?.url,
  };
};
