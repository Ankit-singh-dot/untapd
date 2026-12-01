import type { Metadata } from "next";
import { TimeZone } from "@/components/app/time-zone";
import { getWorkspace } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getTimeZone } from "@/lib/time";
import type { Brief } from "@/lib/types";
import { Onboarding } from "./onboarding";

export const metadata: Metadata = { title: "Set up | Untapd" };

export default async function OnboardingPage() {
  const w = await getWorkspace();
  const tz = await getTimeZone();
  const pictures = await prisma.mediaAsset.findMany({ where: { brandKit: { workspaceId: w.id }, data: { not: null } }, orderBy: { createdAt: "asc" }, take: 14, select: { id: true, description: true, archived: true } });
  const kit = await prisma.brandKit.count({ where: { workspaceId: w.id, logoData: { not: null } } });
  return (
    <>
      <TimeZone known={tz} />
      <Onboarding
        saved={w.brief ? { brief: w.brief as unknown as Brief, pictures: pictures.map((p) => ({ id: p.id, shows: p.description ?? "", off: p.archived })), colours: w.brandKit?.palette ?? [], fonts: w.brandKit?.fonts ?? [], logo: kit > 0, url: w.websiteUrl ?? "" } : null}
        returning={!!w.onboardedAt}
      />
    </>
  );
}
