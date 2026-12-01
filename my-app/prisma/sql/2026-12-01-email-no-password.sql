-- AlterTable
ALTER TABLE "MailMessage" ADD COLUMN     "providerId" TEXT,
ADD COLUMN     "replyCode" TEXT,
ADD COLUMN     "threadId" TEXT;

-- AlterTable
ALTER TABLE "MailReply" ADD COLUMN     "draft" TEXT,
ADD COLUMN     "intent" TEXT;

-- AlterTable
ALTER TABLE "Mailbox" ADD COLUMN     "accessToken" TEXT,
ADD COLUMN     "accessUntil" TIMESTAMP(3),
ADD COLUMN     "kind" TEXT NOT NULL DEFAULT 'smtp',
ADD COLUMN     "readsReplies" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "SendingDomain" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "domain" TEXT NOT NULL,
    "claimed" TEXT,
    "serviceId" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "records" JSONB NOT NULL,
    "verifiedAt" TIMESTAMP(3),
    "checkedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SendingDomain_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SendingDomain_claimed_key" ON "SendingDomain"("claimed");

-- CreateIndex
CREATE UNIQUE INDEX "SendingDomain_workspaceId_domain_key" ON "SendingDomain"("workspaceId", "domain");

-- CreateIndex
CREATE UNIQUE INDEX "MailMessage_replyCode_key" ON "MailMessage"("replyCode");

-- AddForeignKey
ALTER TABLE "SendingDomain" ADD CONSTRAINT "SendingDomain_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Mailboxes connected before this change already read replies over IMAP.
UPDATE "Mailbox" SET "readsReplies" = true WHERE "imapHost" IS NOT NULL;
