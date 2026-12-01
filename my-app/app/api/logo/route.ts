import { getWorkspaceId } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const workspaceId = await getWorkspaceId();
  if (!workspaceId) return new Response(null, { status: 401 });
  const kit = await prisma.brandKit.findUnique({ where: { workspaceId }, select: { logoData: true } });
  if (!kit?.logoData) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(kit.logoData), { headers: { "content-type": "image/png", "cache-control": "private, no-cache" } });
}
