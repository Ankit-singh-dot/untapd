import "server-only";
import { GRAPH_VERSION, graph } from "./facebook";

// ---- Facebook Page ----

type Posted = { id: string; url: string };

function photo(png: Buffer) {
  return new Blob([new Uint8Array(png)], { type: "image/png" });
}

/**
 * Posts to the Page as the Page. One picture goes up as a photo post; several go up unpublished first
 * and are then put in one post together, which Facebook shows as a multi-photo post.
 */
export async function postToFacebookPage(pageId: string, pageToken: string, { text, images }: { text: string; images: Buffer[] }): Promise<Posted> {
  if (images.length === 1) {
    const form = new FormData();
    form.set("source", photo(images[0]), "post.png");
    form.set("message", text);
    form.set("published", "true");
    const r = await graph<{ id: string; post_id?: string }>(`${pageId}/photos`, pageToken, { method: "POST", body: form });
    const id = r.post_id ?? `${pageId}_${r.id}`;
    return { id, url: `https://www.facebook.com/${id}` };
  }

  const media: string[] = [];
  for (const png of images) {
    const form = new FormData();
    form.set("source", photo(png), "slide.png");
    form.set("published", "false");
    media.push((await graph<{ id: string }>(`${pageId}/photos`, pageToken, { method: "POST", body: form })).id);
  }
  const body = new URLSearchParams({ message: text });
  media.forEach((id, i) => body.set(`attached_media[${i}]`, JSON.stringify({ media_fbid: id })));
  const r = await graph<{ id: string }>(`${pageId}/feed`, pageToken, { method: "POST", body });
  return { id: r.id, url: `https://www.facebook.com/${r.id}` };
}

/** Reactions, comments and shares on a Page post. Views need read_insights, which this kind of app is not offered. */
export async function facebookPostStats(postId: string, pageToken: string) {
  const r = await graph<{ reactions?: { summary?: { total_count?: number } }; comments?: { summary?: { total_count?: number } }; shares?: { count?: number } }>(postId, pageToken, {
    query: { fields: "reactions.summary(total_count).limit(0),comments.summary(total_count).limit(0),shares" },
  });
  return { likes: r.reactions?.summary?.total_count ?? 0, comments: r.comments?.summary?.total_count ?? 0, reposts: r.shares?.count ?? 0 };
}

// ---- Instagram ----

/** Instagram's own limits for a caption. */
export const IG_CAPTION_MAX = 2200;
export const IG_HASHTAG_MAX = 30;
export const IG_CAROUSEL_MAX = 10;

/** Unified Login tokens work on graph.facebook.com; tokens from the older Instagram Login use graph.instagram.com. */
export const igBase = (unified: boolean) => (unified ? `https://graph.facebook.com/${GRAPH_VERSION}` : `https://graph.instagram.com/${GRAPH_VERSION}`);

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Instagram fetches the picture itself; this waits until it has, or says why it could not. */
async function ready(base: string, token: string, container: string) {
  for (let i = 0; i < 20; i++) {
    const r = await graph<{ status_code?: string; status?: string }>(`${base}/${container}`, token, { query: { fields: "status_code,status" } });
    if (r.status_code === "FINISHED" || r.status_code === "PUBLISHED") return;
    if (r.status_code === "ERROR" || r.status_code === "EXPIRED") throw new Error(`Instagram could not use the picture (${r.status ?? r.status_code}). Check the post's picture and try again.`);
    await pause(1500);
  }
  throw new Error("Instagram is still preparing the picture. Wait a minute and try again.");
}

/**
 * Posts a photo, or a carousel of up to ten, to the professional account. Instagram takes pictures only by address,
 * so `imageUrls` must be public JPEG links it can fetch.
 */
export async function postToInstagram(base: string, igUserId: string, token: string, { caption, imageUrls }: { caption: string; imageUrls: string[] }): Promise<Posted> {
  const create = (fields: Record<string, string>) => graph<{ id: string }>(`${base}/${igUserId}/media`, token, { method: "POST", body: new URLSearchParams(fields) });

  let container: string;
  if (imageUrls.length === 1) {
    container = (await create({ image_url: imageUrls[0], caption })).id;
  } else {
    const children: string[] = [];
    for (const image_url of imageUrls) children.push((await create({ image_url, is_carousel_item: "true" })).id);
    for (const child of children) await ready(base, token, child);
    container = (await create({ media_type: "CAROUSEL", children: children.join(","), caption })).id;
  }
  await ready(base, token, container);

  const { id } = await graph<{ id: string }>(`${base}/${igUserId}/media_publish`, token, { method: "POST", body: new URLSearchParams({ creation_id: container }) });
  const link = await graph<{ permalink?: string }>(`${base}/${id}`, token, { query: { fields: "permalink" } }).catch(() => ({ permalink: undefined }));
  return { id, url: link.permalink ?? "https://www.instagram.com/" };
}

/** Likes and comments always; views, reach and shares when the sign-in carries Instagram insights. */
export async function instagramPostStats(base: string, mediaId: string, token: string) {
  const counts = await graph<{ like_count?: number; comments_count?: number }>(`${base}/${mediaId}`, token, { query: { fields: "like_count,comments_count" } });
  const numbers: { views?: number; reach?: number; likes: number; comments: number; reposts?: number } = { likes: counts.like_count ?? 0, comments: counts.comments_count ?? 0 };
  const insights = await graph<{ data: { name: string; values?: { value: number }[]; total_value?: { value: number } }[] }>(`${base}/${mediaId}/insights`, token, { query: { metric: "views,reach,shares" } }).catch(() => null);
  for (const m of insights?.data ?? []) {
    const value = m.total_value?.value ?? m.values?.[0]?.value;
    if (typeof value !== "number") continue;
    if (m.name === "views") numbers.views = value;
    if (m.name === "reach") numbers.reach = value;
    if (m.name === "shares") numbers.reposts = value;
  }
  return numbers;
}
