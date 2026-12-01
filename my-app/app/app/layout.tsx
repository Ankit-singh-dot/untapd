import type { Metadata } from "next";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { Shell } from "@/components/app/shell";
import { TimeZone } from "@/components/app/time-zone";
import { getWorkspace } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getTimeZone } from "@/lib/time";

export const metadata: Metadata = { title: "Workspace | Untapd" };

export default async function AppLayout({ children }: { children: ReactNode }) {
  const w = await getWorkspace();
  if (!w.onboardedAt) redirect("/onboarding");
  const [review, leads, replies, logo, tz] = await Promise.all([
    prisma.post.count({ where: { workspaceId: w.id, status: "PENDING_REVIEW" } }),
    prisma.lead.count({ where: { workspaceId: w.id, stage: "NEW" } }),
    prisma.mailReply.count({ where: { workspaceId: w.id, handledAt: null } }),
    prisma.brandKit.count({ where: { workspaceId: w.id, logoData: { not: null } } }),
    getTimeZone(),
  ]);
  return (
    <Shell name={w.name} hasLogo={logo > 0} counts={{ "/app/approvals": review, "/app/leads": leads, "/app/mail": replies }}>
      <TimeZone known={tz} />
      {children}
    </Shell>
  );
}
