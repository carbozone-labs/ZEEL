-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "CopyrightVerificationStatus" AS ENUM ('PENDING', 'VERIFIED', 'REJECTED');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AlterTable EmailLog
ALTER TABLE "EmailLog"
  ADD COLUMN IF NOT EXISTS "submissionId" TEXT,
  ADD COLUMN IF NOT EXISTS "paperId" TEXT,
  ADD COLUMN IF NOT EXISTS "htmlBody" TEXT;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "EmailLog_submissionId_createdAt_idx" ON "EmailLog"("submissionId", "createdAt");

-- CreateTable CopyrightDocument
CREATE TABLE IF NOT EXISTS "CopyrightDocument" (
  "id" TEXT NOT NULL,
  "submissionId" TEXT NOT NULL,
  "versionNumber" INTEGER NOT NULL DEFAULT 1,
  "isCurrent" BOOLEAN NOT NULL DEFAULT true,
  "storageKey" TEXT NOT NULL,
  "originalFileName" TEXT NOT NULL,
  "fileSizeBytes" INTEGER NOT NULL,
  "uploadStatus" TEXT NOT NULL DEFAULT 'UPLOADED',
  "verificationStatus" "CopyrightVerificationStatus" NOT NULL DEFAULT 'PENDING',
  "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "uploadedByAuthorId" TEXT,
  "verifiedAt" TIMESTAMP(3),
  "verifiedById" TEXT,
  "rejectionRemarks" TEXT,

  CONSTRAINT "CopyrightDocument_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "CopyrightDocument_submissionId_uploadedAt_idx" ON "CopyrightDocument"("submissionId", "uploadedAt");
CREATE INDEX IF NOT EXISTS "CopyrightDocument_submissionId_isCurrent_idx" ON "CopyrightDocument"("submissionId", "isCurrent");
CREATE INDEX IF NOT EXISTS "CopyrightDocument_verificationStatus_idx" ON "CopyrightDocument"("verificationStatus");

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "CopyrightDocument" ADD CONSTRAINT "CopyrightDocument_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "Submission"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "CopyrightDocument" ADD CONSTRAINT "CopyrightDocument_verifiedById_fkey" FOREIGN KEY ("verifiedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
