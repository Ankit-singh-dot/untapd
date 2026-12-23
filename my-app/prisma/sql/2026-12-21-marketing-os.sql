-- Brand Brain, Brand Strategy, GTM Engine, vCMO Brief, and Multi-Branch Audit support.
ALTER TABLE "Workspace" ADD COLUMN IF NOT EXISTS "brandProfile" JSONB;
ALTER TABLE "Workspace" ADD COLUMN IF NOT EXISTS "brandStrategy" JSONB;
ALTER TABLE "Workspace" ADD COLUMN IF NOT EXISTS "gtmPlan" JSONB;
ALTER TABLE "Workspace" ADD COLUMN IF NOT EXISTS "vcmoBrief" JSONB;

CREATE TABLE IF NOT EXISTS "Branch" (
  "id" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "city" TEXT NOT NULL,
  "address" TEXT,
  "phone" TEXT,
  "pageUrl" TEXT,
  "gbpUrl" TEXT,
  "instagramHandle" TEXT,
  "rating" DOUBLE PRECISION,
  "reviewCount" INTEGER,
  "reviewNotes" TEXT,
  "score" INTEGER,
  "lastAudit" JSONB,
  "auditedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Branch_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "Branch_workspaceId_idx" ON "Branch"("workspaceId");

DO $$ BEGIN
  ALTER TABLE "Branch" ADD CONSTRAINT "Branch_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
