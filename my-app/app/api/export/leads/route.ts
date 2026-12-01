import { getWorkspaceId } from "@/lib/auth";
import { csvResponse } from "@/lib/csv";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const workspaceId = await getWorkspaceId();
  if (!workspaceId) return new Response(null, { status: 401 });
  const leads = await prisma.lead.findMany({ where: { workspaceId }, orderBy: { createdAt: "desc" } });
  return csvResponse("leads.csv", [
    ["Added", "Name", "Email", "Phone", "Company", "Stage", "Value", "Source", "Message", "Notes"],
    ...leads.map((l) => [l.createdAt.toISOString().slice(0, 10), l.name, l.email, l.phone, l.company, l.stage, l.value, l.source, l.message, l.notes]),
  ]);
}
