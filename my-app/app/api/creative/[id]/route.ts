import { getWorkspaceId } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { renderCreative } from "@/lib/creative";
import { LAYOUTS, type PostDetail } from "@/lib/types";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const workspaceId = await getWorkspaceId();
  if (!workspaceId) return new Response(null, { status: 401 });
  const post = await prisma.post.findFirst({ where: { id: (await params).id, workspaceId } });
  if (!post) return new Response(null, { status: 404 });
  const [kit, asset] = await Promise.all([
    prisma.brandKit.findUnique({ where: { workspaceId }, select: { businessName: true, palette: true, primaryColor: true, fonts: true } }),
    post.assetId ? prisma.mediaAsset.findFirst({ where: { id: post.assetId, brandKit: { workspaceId } }, select: { data: true } }) : null,
  ]);
  const query = new URL(request.url).searchParams;
  const slides = (post.detail as PostDetail | null)?.slides ?? [];
  const n = Number(query.get("slide") ?? 0);
  const slide = n > 0 && slides[n - 1] ? { text: slides[n - 1], n: n + 1, of: slides.length + 1 } : undefined;
  const image = await renderCreative({
    platform: post.platform,
    layout: LAYOUTS.find((l) => l === post.layout) ?? "band",
    overlay: post.overlay || post.headline,
    name: kit?.businessName ?? "",
    palette: kit?.palette.length ? kit.palette : [kit?.primaryColor ?? "#1a1a1a"],
    font: kit?.fonts[0],
    photo: asset?.data ? Buffer.from(asset.data) : null,
    slide,
  });
  const headers = new Headers(image.headers);
  headers.set("cache-control", query.has("v") ? "private, max-age=31536000, immutable" : "private, no-cache");
  if (query.has("download")) headers.set("content-disposition", `attachment; filename="${post.platform.toLowerCase()}-${post.id.slice(-6)}${n ? `-${n + 1}` : ""}.png"`);
  return new Response(image.body, { headers });
}
