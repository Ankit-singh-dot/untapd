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
  // Platforms that can be posted to from here.
  const direct = post.platform === "LINKEDIN" || post.platform === "FACEBOOK" || post.platform === "INSTAGRAM";
  const [brand, pictures, tz, account] = await Promise.all([
    getFrameBrand(),
    prisma.mediaAsset.findMany({ where: { brandKit: { workspaceId: w.id }, data: { not: null }, OR: [{ archived: false }, { id: post.assetId ?? "" }] }, select: { id: true, description: true }, take: 40 }),
    getTimeZone(),
    direct ? prisma.integration.findFirst({ where: { workspaceId: w.id, platform: post.platform, isConnected: true }, select: { accountName: true } }) : null,
  ]);
  const autoStats = !!account && (post.platform !== "LINKEDIN" || linkedInStatsEnabled());
  return <Studio key={post.id} post={toView(post, tz)} brand={brand} pictures={pictures.map((p) => ({ id: p.id, shows: p.description ?? "" }))} account={account ? account.accountName ?? "your account" : null} autoStats={autoStats} />;
}
