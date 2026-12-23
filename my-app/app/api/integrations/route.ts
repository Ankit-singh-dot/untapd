import { z } from "zod";
import { getWorkspaceId } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PLATFORMS } from "@/lib/types";

export async function GET() {
  const workspaceId = await getWorkspaceId();
  if (!workspaceId) return Response.json({ error: "Sign in first" }, { status: 401 });
  const rows = await prisma.integration.findMany({
    where: { workspaceId, isConnected: true },
    select: { platform: true, accountName: true, accountId: true },
  });
  return Response.json({ data: rows });
}

export async function DELETE(request: Request) {
  const workspaceId = await getWorkspaceId();
  if (!workspaceId) return Response.json({ error: "Sign in first" }, { status: 401 });
  const body = await request.json().catch(() => null);
  const platformRaw = typeof body?.platform === "string" ? body.platform.toUpperCase() : "";
  const parsed = z.enum(PLATFORMS).safeParse(platformRaw);
  if (!parsed.success) return Response.json({ error: "Unknown platform" }, { status: 400 });
  await prisma.integration.deleteMany({ where: { workspaceId, platform: parsed.data } });
  return Response.json({ ok: true });
}
