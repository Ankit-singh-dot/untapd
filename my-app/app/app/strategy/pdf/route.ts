import { requireWorkspaceId } from "@/lib/auth";
import { buildBrandBrain } from "@/lib/brand-brain";
import { brandStrategyPdf } from "@/lib/strategy-pdf";

export const maxDuration = 60;

export async function GET() {
  const workspaceId = await requireWorkspaceId();
  const brain = await buildBrandBrain(workspaceId);
  if (!brain.strategy) return new Response("No Brand Strategy generated yet", { status: 404 });
  const pdf = await brandStrategyPdf(brain.name, brain.strategy, brain.gtm);
  const slug = brain.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "brand";
  return new Response(new Uint8Array(pdf), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `attachment; filename="${slug}-brand-strategy.pdf"`,
      "cache-control": "private, no-store",
    },
  });
}
