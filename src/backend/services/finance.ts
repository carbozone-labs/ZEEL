import type { Currency, PaymentStatus } from "@prisma/client";
import { prisma } from "@backend/utils/prisma";
import { getJournalConfig } from "@backend/data/journal-data";
import {
  formatInvoiceNumber,
  generateApcInvoicePdf,
  uploadInvoicePdfToR2,
} from "@backend/services/invoice";
import { sendPaymentVerifiedEmail } from "@backend/services/mailer";
import { createInAppNotification } from "@backend/services/notifications";
import { calculateApc, currencyForCountry } from "@backend/services/fees";
import { getPaymentState } from "@backend/services/payment-state";
import { assertReferenceUnused, PaymentError } from "@backend/services/payments";

export function computeCurrencySeparatedTotals(
  payments: {
    currency: Currency;
    amount: { toString(): string } | number;
    refundAmount?: { toString(): string } | number | null;
    paymentStatus: PaymentStatus;
    submittedAt?: Date | null;
  }[]
) {
  let inrVerified = 0;
  let usdVerified = 0;
  let inrRefunded = 0;
  let usdRefunded = 0;
  let pendingCount = 0;
  let failedOrDisputedCount = 0;

  for (const p of payments) {
    const amt = Number(p.amount);
    const refAmt = p.refundAmount ? Number(p.refundAmount) : 0;

    if (p.paymentStatus === "VERIFIED") {
      if (p.currency === "INR") inrVerified += amt;
      else usdVerified += amt;
    } else if (
      p.paymentStatus === "REFUNDED" ||
      p.paymentStatus === "PARTIALLY_REFUNDED"
    ) {
      if (p.currency === "INR") inrRefunded += refAmt || amt;
      else usdRefunded += refAmt || amt;
    } else if (
      (p.paymentStatus === "PENDING" && p.submittedAt !== null) ||
      p.paymentStatus === "AUTHORIZED"
    ) {
      pendingCount += 1;
    } else if (
      p.paymentStatus === "FAILED" ||
      p.paymentStatus === "DISPUTED"
    ) {
      failedOrDisputedCount += 1;
    }
  }

  return {
    inrVerified,
    usdVerified,
    inrRefunded,
    usdRefunded,
    pendingCount,
    failedOrDisputedCount,
  };
}

/**
 * The only path to VERIFIED. Callers must already have checked FINANCE_MANAGE.
 * The status flip is conditional, so double clicks cannot issue two invoices.
 */
export async function finalizeVerifiedPayment(params: {
  paymentId: string;
  actorId: string;
  reconciliationNotes?: string;
}) {
  const year = new Date().getUTCFullYear();

  const updated = await prisma.$transaction(async (tx) => {
    const now = new Date();
    const claimed = await tx.submissionPayment.updateMany({
      where: { id: params.paymentId, paymentStatus: "PENDING", submittedAt: { not: null } },
      data: {
        paymentStatus: "VERIFIED",
        verifiedById: params.actorId,
        verifiedAt: now,
        reconciledAt: now,
        reconciliationNotes: params.reconciliationNotes || null,
      },
    });
    if (claimed.count !== 1) {
      throw new PaymentError("This payment is not awaiting verification.");
    }

    const current = await tx.submissionPayment.findUniqueOrThrow({
      where: { id: params.paymentId },
    });
    let invoiceNumber = current.invoiceNumber;
    if (!invoiceNumber) {
      const seq = await tx.invoiceSequence.upsert({
        where: { year },
        update: { lastNumber: { increment: 1 } },
        create: { year, lastNumber: 1 },
      });
      invoiceNumber = formatInvoiceNumber(year, seq.lastNumber);
    }

    await tx.submissionPaymentAttempt.updateMany({
      where: { paymentId: current.id, outcome: "PENDING" },
      data: {
        outcome: "VERIFIED",
        reviewedById: params.actorId,
        reviewedAt: now,
        reviewNotes: params.reconciliationNotes || null,
      },
    });

    const rec = await tx.submissionPayment.update({
      where: { id: current.id },
      data: { invoiceNumber },
      include: {
        submission: { include: { authors: { where: { isCorresponding: true }, take: 1 } } },
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: params.actorId,
        entityType: "FINANCE",
        entityId: rec.id,
        action: "VERIFY_PAYMENT_AND_INVOICE",
        details: {
          paperId: rec.submission.paperId,
          invoiceNumber,
          currency: rec.currency,
          amount: rec.amount.toString(),
          transactionRef: rec.transactionRef,
        },
      },
    });

    return rec;
  });

  // The approval is committed. Invoice and email problems are reported, not thrown.
  let invoicePdfKey: string | null = null;
  let emailSent = false;
  try {
    const config = await getJournalConfig();
    const corr = updated.submission.authors[0];
    const pdfBytes = await generateApcInvoicePdf({
      invoiceNumber: updated.invoiceNumber!,
      journalTitle: config.journalTitle,
      publisherAddress: config.officeAddress,
      contactEmail: config.contactEmail,
      issnOnline: config.issnOnline,
      paperId: updated.submission.paperId,
      registrationId: updated.submission.registrationId,
      paperTitle: updated.submission.title,
      authorName: corr?.fullName || updated.payerName || "Corresponding Author",
      authorInstitution: corr?.institution || "Academic Institution",
      currency: updated.currency,
      amount: updated.amount.toString(),
      paymentMode: updated.paymentMethod || updated.gateway,
      transactionId: updated.transactionRef || updated.id,
      statusLabel: "PAID",
      issuedAt: updated.verifiedAt || new Date(),
    });

    try {
      invoicePdfKey = await uploadInvoicePdfToR2(pdfBytes, updated.invoiceNumber!);
      await prisma.submissionPayment.update({
        where: { id: updated.id },
        data: { invoicePdfKey },
      });
    } catch (err) {
      console.warn("[Finance] Invoice PDF storage failed; it is regenerated on download:", err);
    }

    const to = corr?.email || updated.payerEmail;
    if (to) {
      const mail = await sendPaymentVerifiedEmail({
        to,
        authorName: corr?.fullName || updated.payerName || "Author",
        paperId: updated.submission.paperId,
        submissionId: updated.submissionId,
        currency: updated.currency,
        amount: updated.amount.toString(),
        transactionRef: updated.transactionRef || updated.id,
        invoiceNumber: updated.invoiceNumber!,
        invoicePdf: Buffer.from(pdfBytes),
        seed: updated.id,
      });
      emailSent = mail.sent;
    }

    await createInAppNotification({
      recipientType: "AUTHOR",
      authorUserId: updated.submission.authorUserId,
      title: `Payment Verified: ${updated.submission.paperId}`,
      message: `Your APC payment (${updated.currency} ${updated.amount.toString()}) has been verified. Invoice ${updated.invoiceNumber} is ready.`,
      linkUrl: `/dashboard/pay/${encodeURIComponent(updated.submissionId)}`,
    });
  } catch (err) {
    console.error("[Finance] Post-approval invoice/email step failed:", err);
  }

  return { payment: updated, invoicePdfKey, emailSent };
}

/**
 * For money received outside UPI (international / bank transfer). Admin only.
 * Proof submitted by an author must go through the review queue instead.
 */
export async function recordOfflinePayment(params: {
  submissionId: string;
  actorId: string;
  includeDoi: boolean;
  transactionRef: string;
  notes: string;
}) {
  const submission = await prisma.submission.findUnique({
    where: { id: params.submissionId },
    include: { payment: true },
  });
  if (!submission) throw new PaymentError("Submission not found.", 404);
  if (submission.status !== "ACCEPTED") {
    throw new PaymentError("Only ACCEPTED manuscripts can be marked as paid.", 400);
  }
  const state = getPaymentState(submission.payment);
  if (state !== "AWAITING" && state !== "REJECTED") {
    throw new PaymentError(
      state === "UNDER_REVIEW"
        ? "The author has submitted proof. Review it on the Finance page."
        : "A payment for this manuscript is already recorded."
    );
  }
  await assertReferenceUnused(params.transactionRef, submission.id);

  const currency = currencyForCountry(submission.country);
  const amount = calculateApc(currency, params.includeDoi);
  const data = {
    currency,
    amount,
    includeDoi: params.includeDoi,
    gateway: "BANK_TRANSFER" as const,
    paymentMethod: "OFFLINE_ADMIN_RECORDED",
    transactionRef: params.transactionRef,
    activeTransactionRef: params.transactionRef,
    receiptNotes: params.notes,
    submittedAt: new Date(),
    paymentStatus: "PENDING" as const,
    // Proof fields from an earlier rejected attempt stay in the attempt history only.
    paymentScreenshotKey: null,
    payerName: null,
    payerUpiId: null,
    paymentApp: null,
    paymentDate: null,
    paymentTime: null,
  };
  const payment = await prisma.$transaction(async (tx) => {
    const row = await tx.submissionPayment.upsert({
      where: { submissionId: submission.id },
      update: data,
      create: { submissionId: submission.id, ...data },
    });
    const last = await tx.submissionPaymentAttempt.aggregate({
      where: { paymentId: row.id },
      _max: { attemptNumber: true },
    });
    await tx.submissionPaymentAttempt.create({
      data: {
        paymentId: row.id,
        attemptNumber: (last._max.attemptNumber ?? 0) + 1,
        currency,
        amount,
        includeDoi: params.includeDoi,
        transactionRef: params.transactionRef,
        receiptNotes: params.notes,
      },
    });
    return row;
  });

  return finalizeVerifiedPayment({
    paymentId: payment.id,
    actorId: params.actorId,
    reconciliationNotes: params.notes,
  });
}
