import { getWorkspaceId } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { renderPostCreative } from "@/lib/creative";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const workspaceId = await getWorkspaceId();
  if (!workspaceId) return new Response(null, { status: 401 });
  const post = await prisma.post.findFirst({ where: { id: (await params).id, workspaceId } });
  if (!post) return new Response(null, { status: 404 });
  const query = new URL(request.url).searchParams;
  const n = Number(query.get("slide") ?? 0);
  const image = await renderPostCreative(post, workspaceId, n);
  const headers = new Headers(image.headers);
  headers.set("cache-control", query.has("v") ? "private, max-age=31536000, immutable" : "private, no-cache");
  if (query.has("download")) headers.set("content-disposition", `attachment; filename="${post.platform.toLowerCase()}-${post.id.slice(-6)}${n ? `-${n + 1}` : ""}.png"`);
  return new Response(image.body, { headers });
}
