import "server-only";
import { graph } from "./facebook";

/**
 * Reads any public Instagram Business or Creator account through Meta's Business Discovery API, using the
 * workspace's own connected Instagram account. This is Meta's supported way to look at another account:
 * no scraping, and it works for competitors as well as the brand itself. Personal accounts are not visible.
 */

export interface DiscoveredMedia {
  id: string;
  caption?: string;
  media_type: "IMAGE" | "VIDEO" | "CAROUSEL_ALBUM" | string;
  media_product_type?: string;
  media_url?: string;
  thumbnail_url?: string;
  permalink: string;
  timestamp: string;
  like_count?: number;
  comments_count?: number;
}

export interface DiscoveredAccount {
  id: string;
  username: string;
  name?: string;
  biography?: string;
  website?: string;
  followers_count?: number;
  follows_count?: number;
  media_count?: number;
  profile_picture_url?: string;
  media?: { data: DiscoveredMedia[] };
}

/** Takes "@name", "name" or an instagram.com link and returns the bare handle. */
export function instagramHandle(input: string) {
  const t = input.trim();
  const fromUrl = /instagram\.com\/([A-Za-z0-9._]{1,30})/i.exec(t)?.[1];
  const handle = (fromUrl ?? t).replace(/^@/, "").replace(/\/.*$/, "");
  if (!/^[A-Za-z0-9._]{1,30}$/.test(handle) || ["p", "reel", "explore", "stories"].includes(handle.toLowerCase())) throw new Error("Use an Instagram handle like @yourbrand or a profile link");
  return handle.toLowerCase();
}

const FIELDS = "id,username,name,biography,website,followers_count,follows_count,media_count,profile_picture_url";
const MEDIA = "id,caption,media_type,media_product_type,media_url,thumbnail_url,permalink,timestamp,like_count,comments_count";

export class DiscoveryAccessError extends Error {}

/**
 * The connected account itself is read directly, which needs only instagram_basic. Any other account goes through
 * Business Discovery, which also needs instagram_manage_insights and pages_read_engagement on the login.
 */
export async function discoverInstagram(base: string, ownId: string, token: string, handle: string, posts = 30): Promise<DiscoveredAccount> {
  const own = await graph<DiscoveredAccount>(`${base}/${ownId}`, token, { query: { fields: FIELDS } }).catch(() => null);
  if (own && own.username.toLowerCase() === handle.toLowerCase()) {
    const media = await graph<{ data: DiscoveredMedia[] }>(`${base}/${ownId}/media`, token, { query: { fields: MEDIA, limit: String(posts) } });
    return { ...own, media };
  }
  try {
    const r = await graph<{ business_discovery?: DiscoveredAccount }>(`${base}/${ownId}`, token, {
      query: { fields: `business_discovery.username(${handle}){${FIELDS},media.limit(${posts}){${MEDIA}}}` },
    });
    if (!r.business_discovery) throw new Error(`Instagram did not return @${handle}.`);
    return r.business_discovery;
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    if (/\(#10\)|permission/i.test(message)) throw new DiscoveryAccessError("Reading other Instagram accounts needs one more permission. Reconnect Instagram in Integrations, then run the audit again.");
    if (/\(#110\)|cannot be found|invalid user id|\(#100\)/i.test(message)) throw new Error(`@${handle} is not a public Business or Creator account, so Instagram does not share its data.`);
    throw e;
  }
}
