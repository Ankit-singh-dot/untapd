-- Facebook and Instagram: which Page or account is linked, and the Pages and ad accounts allowed.
ALTER TABLE "Integration" ADD COLUMN IF NOT EXISTS "accountId" TEXT;
ALTER TABLE "Integration" ADD COLUMN IF NOT EXISTS "details" JSONB;
