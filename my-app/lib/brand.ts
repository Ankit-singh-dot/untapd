import "server-only";
import { getWorkspace } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { brandPair } from "@/lib/creative";
import type { FrameBrand } from "@/components/app/post-frame";

export async function getFrameBrand(): Promise<FrameBrand> {
  const w = await getWorkspace();
  const logo = await prisma.brandKit.count({ where: { workspaceId: w.id, logoData: { not: null } } });
  return { name: w.brandKit?.businessName ?? w.name, hasLogo: logo > 0, colour: brandPair(w.brandKit?.palette ?? []).main, site: (w.websiteUrl ?? "").replace(/^https?:\/\/(www\.)?/, "").replace(/\/.*$/, "") };
}
