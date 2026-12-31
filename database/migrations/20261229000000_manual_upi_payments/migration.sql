-- Manual UPI payments with admin verification.
-- Additive only: no table, column, enum value or row is dropped or rewritten.
-- Old online-gateway columns stay in place as historical data.

ALTER TABLE "SubmissionPayment"
  ADD COLUMN IF NOT EXISTS "includeDoi" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "payerUpiId" TEXT,
  ADD COLUMN IF NOT EXISTS "paymentDate" DATE,
  ADD COLUMN IF NOT EXISTS "paymentTime" TEXT,
  ADD COLUMN IF NOT EXISTS "paymentApp" TEXT,
  ADD COLUMN IF NOT EXISTS "paymentScreenshotKey" TEXT,
  ADD COLUMN IF NOT EXISTS "activeTransactionRef" TEXT,
  ADD COLUMN IF NOT EXISTS "declarationAcceptedAt" TIMESTAMP(3);

-- Reserve references already pending or verified (first record wins if old data has duplicates).
UPDATE "SubmissionPayment" p
SET "activeTransactionRef" = r.ref
FROM (
  SELECT DISTINCT ON (upper(btrim("transactionRef"))) "id", upper(btrim("transactionRef")) AS ref
  FROM "SubmissionPayment"
  WHERE btrim(coalesce("transactionRef", '')) <> ''
    AND "paymentStatus" IN ('PENDING', 'VERIFIED')
  ORDER BY upper(btrim("transactionRef")), "submittedAt" NULLS LAST, "id"
) r
WHERE p."id" = r."id";

CREATE UNIQUE INDEX IF NOT EXISTS "SubmissionPayment_activeTransactionRef_key"
  ON "SubmissionPayment"("activeTransactionRef");
CREATE INDEX IF NOT EXISTS "SubmissionPayment_paymentStatus_submittedAt_idx"
  ON "SubmissionPayment"("paymentStatus", "submittedAt");
CREATE INDEX IF NOT EXISTS "SubmissionPayment_transactionRef_idx"
  ON "SubmissionPayment"("transactionRef");

CREATE TABLE IF NOT EXISTS "SubmissionPaymentAttempt" (
  "id" TEXT NOT NULL,
  "paymentId" TEXT NOT NULL,
  "attemptNumber" INTEGER NOT NULL,
  "currency" "Currency" NOT NULL,
  "amount" DECIMAL(10,2) NOT NULL,
  "includeDoi" BOOLEAN NOT NULL DEFAULT false,
  "transactionRef" TEXT,
  "payerName" TEXT,
  "payerUpiId" TEXT,
  "paymentApp" TEXT,
  "paymentDate" DATE,
  "paymentTime" TEXT,
  "receiptNotes" TEXT,
  "screenshotKey" TEXT,
  "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "outcome" "PaymentStatus" NOT NULL DEFAULT 'PENDING',
  "reviewedById" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "reviewNotes" TEXT,
  CONSTRAINT "SubmissionPaymentAttempt_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "SubmissionPaymentAttempt_paymentId_fkey" FOREIGN KEY ("paymentId")
    REFERENCES "SubmissionPayment"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "SubmissionPaymentAttempt_reviewedById_fkey" FOREIGN KEY ("reviewedById")
    REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "SubmissionPaymentAttempt_paymentId_attemptNumber_key"
  ON "SubmissionPaymentAttempt"("paymentId", "attemptNumber");

-- Seed history from earlier manual submissions.
INSERT INTO "SubmissionPaymentAttempt" (
  "id", "paymentId", "attemptNumber", "currency", "amount", "transactionRef", "payerName",
  "receiptNotes", "submittedAt", "outcome", "reviewedById", "reviewedAt", "reviewNotes"
)
SELECT gen_random_uuid()::text, "id", 1, "currency", "amount", "transactionRef", "payerName",
  "receiptNotes", "submittedAt", "paymentStatus", "verifiedById", "verifiedAt", "reconciliationNotes"
FROM "SubmissionPayment"
WHERE "submittedAt" IS NOT NULL
ON CONFLICT ("paymentId", "attemptNumber") DO NOTHING;
