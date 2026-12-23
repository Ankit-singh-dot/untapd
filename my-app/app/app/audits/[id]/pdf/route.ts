import { requireWorkspaceId } from "@/lib/auth";
import { reportPdf } from "@/lib/audit/pdf";
import type { AnyReport } from "@/lib/audit/types";
import { prisma } from "@/lib/prisma";

export const maxDuration = 60;

/** The report as a PDF, made when asked for. Only the workspace that owns the report can download it. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const workspaceId = await requireWorkspaceId();
  const row = await prisma.report.findFirst({ where: { id, workspaceId }, select: { kind: true, target: true, createdAt: true, data: true } });
  if (!row) return new Response("Not found", { status: 404 });
  const pdf = await reportPdf(row.data as unknown as AnyReport);
  const slug = row.target.split(" ")[0].replace(/[^a-z0-9.-]/gi, "") || "report";
  const name = `${row.kind}-audit-${slug}-${row.createdAt.toISOString().slice(0, 10)}.pdf`;
  return new Response(new Uint8Array(pdf), {
    headers: { "content-type": "application/pdf", "content-disposition": `attachment; filename="${name}"`, "cache-control": "private, no-store" },
  });
}
