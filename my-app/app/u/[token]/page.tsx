import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { LeaveForm } from "./form";

export const metadata: Metadata = { title: "Unsubscribe", robots: { index: false } };

export default async function LeavePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const contact = await prisma.contact.findUnique({ where: { token }, select: { status: true, workspace: { select: { name: true } } } });
  if (!contact) notFound();
  return (
    <main className="grid min-h-svh place-items-center bg-paper p-6 text-ink">
      <div className="max-w-xl"><LeaveForm token={token} name={contact.workspace.name} gone={contact.status !== "ACTIVE"} /></div>
    </main>
  );
}
