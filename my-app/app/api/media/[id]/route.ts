import sharp from "sharp";
import { getWorkspaceId } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const workspaceId = await getWorkspaceId();
  if (!workspaceId) return new Response(null, { status: 401 });
  const asset = await prisma.mediaAsset.findFirst({ where: { id: (await params).id, brandKit: { workspaceId } }, select: { data: true } });
  if (!asset?.data) return new Response(null, { status: 404 });
  const width = Number(new URL(request.url).searchParams.get("w"));
  const body = [320, 640, 960].includes(width) ? await sharp(asset.data).resize(width, undefined, { withoutEnlargement: true }).jpeg({ quality: 78 }).toBuffer() : asset.data;
  return new Response(new Uint8Array(body), { headers: { "content-type": "image/jpeg", "cache-control": "private, max-age=31536000, immutable" } });
}
