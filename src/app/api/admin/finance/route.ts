import { NextResponse } from "next/server";
import { z } from "zod";
import type { PaymentStatus } from "@prisma/client";
import { prisma } from "@backend/utils/prisma";
import { requirePermission } from "@backend/auth/rbac";
import {
  computeCurrencySeparatedTotals,
  finalizeVerifiedPayment,
} from "@backend/services/finance";
import { csvCell, financeWhere } from "@backend/services/finance-query";
import { PaymentError, rejectPayment } from "@backend/services/payments";

const financeActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("APPROVE_UTR"),
    paymentId: z.string().uuid(),
    notes: z.string().trim().max(500).optional(),
  }),
  z.object({
    action: z.literal("REJECT_UTR"),
    paymentId: z.string().uuid(),
    notes: z.string().trim().min(5, "Enter a rejection reason (at least 5 characters).").max(500),
  }),
  z.object({
    action: z.literal("RECORD_REFUND"),
    paymentId: z.string().uuid(),
    refundAmount: z.coerce.number().positive(),
    refundRef: z.string().trim().max(120).optional().or(z.literal("")),
    refundReason: z
      .string()
      .trim()
      .min(5, "Refund reason must be at least 5 characters.")
      .max(1000),
  }),
]);

const fail = (message: string, status: number) =>
  NextResponse.json({ success: false, message }, { status });

export async function GET(request: Request) {
  const auth = await requirePermission("FINANCE_MANAGE");
  if ("errorResponse" in auth) return auth.errorResponse;

  const { searchParams } = new URL(request.url);
  const payments = await prisma.submissionPayment.findMany({
    where: financeWhere(searchParams),
    orderBy: [{ submittedAt: { sort: "desc", nulls: "last" } }, { id: "asc" }],
    include: {
      submission: {
        select: {
          id: true,
          paperId: true,
          registrationId: true,
          title: true,
          status: true,
          authorUser: { select: { fullName: true, email: true } },
          authors: {
            where: { isCorresponding: true },
            take: 1,
            select: { fullName: true, email: true },
          },
        },
      },
      verifiedBy: { select: { fullName: true } },
    },
  });

  if (searchParams.get("format") === "csv") {
    const header = [
      "InvoiceNumber", "PaperID", "RegistrationID", "Title", "AuthorName", "AuthorEmail",
      "Currency", "Amount", "Method", "Status", "TransactionRef", "PaymentDate",
      "PaymentTime", "PayerName", "PayerUPI", "PaymentApp", "SubmittedAt", "VerifiedAt",
      "VerifiedBy", "RefundAmount", "RefundReason",
    ];
    const rows = payments.map((p) => {
      const author = p.submission.authors[0] ?? p.submission.authorUser;
      return [
        p.invoiceNumber, p.submission.paperId, p.submission.registrationId,
        p.submission.title, author?.fullName, author?.email, p.currency,
        p.amount.toString(), p.paymentMethod || p.gateway, p.paymentStatus,
        p.transactionRef || p.legacyGatewayPaymentId,
        p.paymentDate?.toISOString().slice(0, 10), p.paymentTime, p.payerName,
        p.payerUpiId, p.paymentApp, p.submittedAt?.toISOString(),
        p.verifiedAt?.toISOString(), p.verifiedBy?.fullName,
        p.refundAmount?.toString(), p.refundReason,
      ].map(csvCell).join(",");
    });
    return new NextResponse([header.join(","), ...rows].join("\n"), {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="bjdd-finance-ledger.csv"`,
        "Cache-Control": "no-store",
      },
    });
  }

  const totals = computeCurrencySeparatedTotals(payments);
  return NextResponse.json({ success: true, payments, totals });
}

export async function POST(request: Request) {
  const auth = await requirePermission("FINANCE_MANAGE");
  if ("errorResponse" in auth) return auth.errorResponse;

  const parsed = financeActionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message || "Invalid finance action.", 400);
  }
  const data = parsed.data;

  try {
    if (data.action === "APPROVE_UTR") {
      const result = await finalizeVerifiedPayment({
        paymentId: data.paymentId,
        actorId: auth.user.sub,
        reconciliationNotes: data.notes,
      });
      return NextResponse.json({
        success: true,
        invoiceNumber: result.payment.invoiceNumber,
        status: result.payment.paymentStatus,
        emailSent: result.emailSent,
      });
    }

    if (data.action === "REJECT_UTR") {
      const updated = await rejectPayment({
        paymentId: data.paymentId,
        actorId: auth.user.sub,
        reason: data.notes,
      });
      return NextResponse.json({ success: true, status: updated.paymentStatus });
    }

    const current = await prisma.submissionPayment.findUnique({
      where: { id: data.paymentId },
    });
    if (!current) return fail("Payment record not found.", 404);
    if (!["VERIFIED", "PARTIALLY_REFUNDED"].includes(current.paymentStatus)) {
      return fail("Only verified payments can be refunded.", 409);
    }
    if (data.refundAmount > Number(current.amount)) {
      return fail("Refund cannot exceed the amount paid.", 400);
    }
    const newStatus: PaymentStatus =
      data.refundAmount >= Number(current.amount) ? "REFUNDED" : "PARTIALLY_REFUNDED";

    const refunded = await prisma.$transaction(async (tx) => {
      const rec = await tx.submissionPayment.update({
        where: { id: current.id },
        data: {
          paymentStatus: newStatus,
          refundAmount: data.refundAmount,
          refundRef: data.refundRef || null,
          refundReason: data.refundReason,
          refundedAt: new Date(),
          reconciledAt: new Date(),
        },
      });
      await tx.auditLog.create({
        data: {
          actorId: auth.user.sub,
          entityType: "FINANCE",
          entityId: rec.id,
          action: "RECORD_REFUND",
          details: {
            currency: rec.currency,
            refundAmount: data.refundAmount,
            refundRef: data.refundRef || null,
            refundReason: data.refundReason,
            status: newStatus,
          },
        },
      });
      return rec;
    });

    return NextResponse.json({
      success: true,
      status: refunded.paymentStatus,
      refundAmount: refunded.refundAmount?.toString(),
    });
  } catch (error) {
    if (error instanceof PaymentError) return fail(error.message, error.status);
    console.error("POST /api/admin/finance error:", error);
    return fail("The finance action failed.", 500);
  }
}
