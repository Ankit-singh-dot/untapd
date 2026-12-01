import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { auth, currentUser } from "@clerk/nextjs/server";
import { prisma } from "@/lib/prisma";

/** The signed-in person's workspace id, created on first visit. Every query must be scoped by it. */
export const getWorkspaceId = cache(async (): Promise<string | null> => {
  const { userId } = await auth();
  if (!userId) return null;

  const member = await prisma.workspaceMember.findFirst({
    where: { userId },
    orderBy: { createdAt: "asc" },
    select: { workspaceId: true },
  });
  if (member) return member.workspaceId;

  const user = await currentUser();
  const email = user?.primaryEmailAddress?.emailAddress ?? `${userId}@no-email.local`;
  const name = user?.firstName ? `${user.firstName}'s workspace` : "My workspace";
  // Several requests can arrive together on a first visit. "Insert unless it exists" covers every unique
  // column at once, where an upsert only covers the one it looks up by.
  const details = { id: userId, fullName: user?.fullName, avatarUrl: user?.imageUrl };
  await prisma.user.createMany({ data: [{ ...details, email }], skipDuplicates: true });
  if (!(await prisma.user.findUnique({ where: { id: userId }, select: { id: true } }))) {
    // Another account already holds this email, for example one deleted and made again in Clerk.
    // This person gets their own space: matching on email must never open someone else's.
    await prisma.user.createMany({ data: [{ ...details, email: `${userId}@no-email.local` }], skipDuplicates: true });
  }
  const slug = `u-${userId.toLowerCase()}`;
  await prisma.workspace.createMany({ data: [{ name, slug }], skipDuplicates: true });
  const workspace = await prisma.workspace.findUniqueOrThrow({ where: { slug }, select: { id: true } });
  await prisma.workspaceMember.createMany({ data: [{ workspaceId: workspace.id, userId, role: "OWNER" }], skipDuplicates: true });
  return workspace.id;
});

/** For pages and server actions: sends people who are signed out to sign in. */
export async function requireWorkspaceId() {
  const id = await getWorkspaceId();
  if (!id) redirect("/sign-in");
  return id;
}

export const getWorkspace = cache(async () => {
  const id = await requireWorkspaceId();
  const workspace = await prisma.workspace.findUniqueOrThrow({
    where: { id },
    include: {
      brandKit: { omit: { logoData: true } },
      preferences: true,
    },
  });
  return workspace;
});
