import { prisma } from "@/lib/prisma";

/** Only the one picture chosen for a live form is public. */
export async function GET(_: Request, { params }: { params: Promise<{ slug: string }> }) {
  const form = await prisma.leadForm.findFirst({ where: { slug: (await params).slug, isLive: true }, select: { assetId: true, workspaceId: true } });
  if (!form?.assetId) return new Response(null, { status: 404 });
  const asset = await prisma.mediaAsset.findFirst({ where: { id: form.assetId, brandKit: { workspaceId: form.workspaceId } }, select: { data: true } });
  if (!asset?.data) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(asset.data), { headers: { "content-type": "image/jpeg", "cache-control": "public, max-age=3600" } });
}
