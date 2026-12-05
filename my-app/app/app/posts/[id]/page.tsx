import { notFound } from "next/navigation";
import { getFrameBrand } from "@/lib/brand";
import { getWorkspace } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getTimeZone } from "@/lib/time";
import { linkedInStatsEnabled } from "@/lib/social/linkedin";
import { toView } from "@/lib/view";
import { Studio } from "./studio";

export default async function PostPage({ params }: { params: Promise<{ id: string }> }) {
  const w = await getWorkspace();
  const post = await prisma.post.findFirst({ where: { id: (await params).id, workspaceId: w.id } });
  if (!post) notFound();
  const [brand, pictures, tz, linkedIn] = await Promise.all([
    getFrameBrand(),
    prisma.mediaAsset.findMany({ where: { brandKit: { workspaceId: w.id }, data: { not: null }, OR: [{ archived: false }, { id: post.assetId ?? "" }] }, select: { id: true, description: true }, take: 40 }),
    getTimeZone(),
    post.platform === "LINKEDIN" ? prisma.integration.findFirst({ where: { workspaceId: w.id, platform: "LINKEDIN", isConnected: true }, select: { accountName: true } }) : null,
  ]);
  return <Studio key={post.id} post={toView(post, tz)} brand={brand} pictures={pictures.map((p) => ({ id: p.id, shows: p.description ?? "" }))} linkedIn={linkedIn ? linkedIn.accountName ?? "your profile" : null} autoStats={!!linkedIn && linkedInStatsEnabled()} />;
}
