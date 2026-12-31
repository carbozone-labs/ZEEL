import crypto from "crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@backend/utils/prisma";
import {
  deletePrivateFile,
  uploadPrivateBuffer,
  verifyProofImage,
} from "@backend/integrations/storage";
import { calculateApc, currencyForCountry } from "@backend/services/fees";
import { getPaymentState } from "@backend/services/payment-state";
import {
  sendPaymentRejectedEmail,
  sendPaymentSubmittedEmail,
} from "@backend/services/mailer";
import {
  createInAppNotification,
  notifyEditorialStaff,
} from "@backend/services/notifications";

export class PaymentError extends Error {
  constructor(
    message: string,
    readonly status: number = 409
  ) {
    super(message);
  }
}

const DUPLICATE_REF =
  "This transaction ID has already been submitted. Check the number or contact the Editorial Office.";

export async function assertReferenceUnused(ref: string, submissionId: string) {
  const clash = await prisma.submissionPayment.findFirst({
    where: {
      submissionId: { not: submissionId },
      OR: [
        { activeTransactionRef: ref },
        {
          transactionRef: { equals: ref, mode: "insensitive" },
          paymentStatus: { in: ["PENDING", "VERIFIED", "REFUNDED", "PARTIALLY_REFUNDED"] },
        },
      ],
    },
    select: { id: true },
  });
  if (clash) throw new PaymentError(DUPLICATE_REF);
}

export async function submitManualPayment(params: {
  authorId: string;
  authorEmail: string;
  submissionId: string;
  includeDoi: boolean;
  transactionRef: string;
  paymentDate: string;
  paymentTime: string;
  payerName: string;
  payerUpiId: string;
  paymentApp: string;
  receiptNotes: string;
  proof: { buffer: Buffer; name: string; mime: string };
}) {
  const submission = await prisma.submission.findFirst({
    where: { id: params.submissionId, authorUserId: params.authorId },
    include: { payment: true, authors: { where: { isCorresponding: true }, take: 1 } },
  });
  if (!submission) throw new PaymentError("Submission not found for your account.", 404);
  if (submission.status !== "ACCEPTED") {
    throw new PaymentError("APC payment is only enabled for ACCEPTED manuscripts.", 400);
  }
  if (currencyForCountry(submission.country) !== "INR") {
    throw new PaymentError(
      "UPI accepts Indian Rupees only. Please contact the Editorial Office for international payment.",
      400
    );
  }
  const state = getPaymentState(submission.payment);
  if (state !== "AWAITING" && state !== "REJECTED") {
    throw new PaymentError("A payment for this manuscript is already recorded.");
  }

  const image = verifyProofImage(params.proof.buffer, params.proof.name, params.proof.mime);
  if (!image.valid) throw new PaymentError(image.error, 400);
  await assertReferenceUnused(params.transactionRef, submission.id);

  const amount = calculateApc("INR", params.includeDoi);
  const stored = await uploadPrivateBuffer({
    buffer: params.proof.buffer,
    objectKey: `payment-proofs/${new Date().getUTCFullYear()}/${crypto.randomUUID()}.${image.ext}`,
    contentType: image.mime,
  });

  let result: { paymentId: string; attemptNumber: number };
  try {
    result = await prisma.$transaction(async (tx) => {
      const row =
        submission.payment ??
        (await tx.submissionPayment.create({
          data: { submissionId: submission.id, currency: "INR", amount },
        }));
      const submittedAt = new Date();
      const data = {
        currency: "INR" as const,
        amount,
        includeDoi: params.includeDoi,
        gateway: "MANUAL_UTR" as const,
        paymentMethod: "UPI",
        transactionRef: params.transactionRef,
        activeTransactionRef: params.transactionRef,
        payerName: params.payerName,
        payerUpiId: params.payerUpiId || null,
        payerEmail: params.authorEmail,
        paymentApp: params.paymentApp,
        paymentDate: new Date(`${params.paymentDate}T00:00:00Z`),
        paymentTime: params.paymentTime || null,
        receiptNotes: params.receiptNotes || null,
        paymentScreenshotKey: stored.url,
        declarationAcceptedAt: submittedAt,
        submittedAt,
      };
      // Conditional update: only one concurrent request can move the record into review.
      const claimed = await tx.submissionPayment.updateMany({
        where: {
          id: row.id,
          OR: [
            { paymentStatus: "PENDING", submittedAt: null },
            { paymentStatus: { in: ["FAILED", "INITIATED", "EXPIRED", "CANCELLED"] } },
          ],
        },
        data: {
          ...data,
          paymentStatus: "PENDING",
          reconciliationNotes: null,
          reconciledAt: null,
          verifiedAt: null,
          verifiedById: null,
        },
      });
      if (claimed.count !== 1) {
        throw new PaymentError("A payment for this manuscript is already recorded.");
      }

      const last = await tx.submissionPaymentAttempt.aggregate({
        where: { paymentId: row.id },
        _max: { attemptNumber: true },
      });
      const attemptNumber = (last._max.attemptNumber ?? 0) + 1;
      await tx.submissionPaymentAttempt.create({
        data: {
          paymentId: row.id,
          attemptNumber,
          currency: data.currency,
          amount,
          includeDoi: data.includeDoi,
          transactionRef: data.transactionRef,
          payerName: data.payerName,
          payerUpiId: data.payerUpiId,
          paymentApp: data.paymentApp,
          paymentDate: data.paymentDate,
          paymentTime: data.paymentTime,
          receiptNotes: data.receiptNotes,
          screenshotKey: stored.url,
          submittedAt,
        },
      });
      return { paymentId: row.id, attemptNumber };
    });
  } catch (error) {
    await deletePrivateFile(stored.url).catch(() => {});
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new PaymentError(
        String(error.meta?.target).includes("activeTransactionRef")
          ? DUPLICATE_REF
          : "A payment for this manuscript is already being recorded. Refresh the page."
      );
    }
    throw error;
  }

  const corresponding = submission.authors[0];
  await sendPaymentSubmittedEmail({
    to: corresponding?.email || params.authorEmail,
    authorName: corresponding?.fullName || params.payerName,
    paperId: submission.paperId,
    submissionId: submission.id,
    amount: amount.toFixed(2),
    currency: "INR",
    transactionRef: params.transactionRef,
    seed: `${result.paymentId}:${result.attemptNumber}`,
  }).catch((err) => console.error("[Payments] Submission email failed:", err));

  await Promise.all([
    createInAppNotification({
      recipientType: "AUTHOR",
      authorUserId: submission.authorUserId,
      title: `Payment Submitted: ${submission.paperId}`,
      message: `Your UPI payment proof (Ref: ${params.transactionRef}) has been submitted and is under verification by the Editorial Office.`,
      linkUrl: `/dashboard/pay/${encodeURIComponent(submission.id)}`,
    }),
    notifyEditorialStaff({
      title: `UPI Payment Pending Verification: ${submission.paperId}`,
      message: `Author submitted UTR ${params.transactionRef} (INR ${amount.toFixed(2)}). Review and verify in Finance.`,
      linkUrl: "/admin/finance",
      roles: ["SUPER_ADMIN", "FINANCE"],
    }),
  ]);

  return result;
}

export async function rejectPayment(params: { paymentId: string; actorId: string; reason: string }) {
  const rejected = await prisma.$transaction(async (tx) => {
    const now = new Date();
    const claimed = await tx.submissionPayment.updateMany({
      where: { id: params.paymentId, paymentStatus: "PENDING", submittedAt: { not: null } },
      data: {
        paymentStatus: "FAILED",
        activeTransactionRef: null,
        reconciledAt: now,
        reconciliationNotes: params.reason,
      },
    });
    if (claimed.count !== 1) {
      throw new PaymentError("This payment is not awaiting verification.");
    }
    await tx.submissionPaymentAttempt.updateMany({
      where: { paymentId: params.paymentId, outcome: "PENDING" },
      data: {
        outcome: "FAILED",
        reviewedById: params.actorId,
        reviewedAt: now,
        reviewNotes: params.reason,
      },
    });
    const rec = await tx.submissionPayment.findUniqueOrThrow({
      where: { id: params.paymentId },
      include: {
        attempts: { orderBy: { attemptNumber: "desc" }, take: 1 },
        submission: { include: { authors: { where: { isCorresponding: true }, take: 1 } } },
      },
    });
    await tx.auditLog.create({
      data: {
        actorId: params.actorId,
        entityType: "FINANCE",
        entityId: rec.id,
        action: "REJECT_PAYMENT",
        details: {
          paperId: rec.submission.paperId,
          transactionRef: rec.transactionRef,
          attempt: rec.attempts[0]?.attemptNumber ?? null,
          reason: params.reason,
        },
      },
    });
    return rec;
  });

  const corr = rejected.submission.authors[0];
  const to = corr?.email || rejected.payerEmail;
  if (to) {
    await sendPaymentRejectedEmail({
      to,
      authorName: corr?.fullName || rejected.payerName || "Author",
      paperId: rejected.submission.paperId,
      submissionId: rejected.submissionId,
      transactionRef: rejected.transactionRef || "",
      reason: params.reason,
      seed: `${rejected.id}:${rejected.attempts[0]?.attemptNumber ?? 0}`,
    }).catch((err) => console.error("[Payments] Rejection email failed:", err));
  }
  await createInAppNotification({
    recipientType: "AUTHOR",
    authorUserId: rejected.submission.authorUserId,
    title: `Payment Resubmission Required: ${rejected.submission.paperId}`,
    message: `Your payment verification failed (${params.reason}). Please review the remarks and resubmit valid payment details.`,
    linkUrl: `/dashboard/pay/${encodeURIComponent(rejected.submissionId)}`,
  });
  return rejected;
}
