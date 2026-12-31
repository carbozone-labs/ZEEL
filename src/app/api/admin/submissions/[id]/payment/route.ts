import { NextResponse } from "next/server";
import { prisma } from "@backend/utils/prisma";
import { notifyAuthor } from "@backend/services/mailer";
import { requirePermission } from "@backend/auth/rbac";
import { submissionPaymentActionSchema } from "@backend/utils/validators";
import { recordOfflinePayment } from "@backend/services/finance";
import { PaymentError } from "@backend/services/payments";
import { calculateApc, currencyForCountry } from "@backend/services/fees";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requirePermission("FINANCE_MANAGE");
  if ("errorResponse" in auth) return auth.errorResponse;

  const { id } = await context.params;
  const parsed = submissionPaymentActionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, message: parsed.error.issues[0]?.message || "Invalid request." },
      { status: 400 }
    );
  }
  const data = parsed.data;

  try {
    if (data.action === "RECORD_OFFLINE") {
      const result = await recordOfflinePayment({
        submissionId: id,
        actorId: auth.user.sub,
        includeDoi: data.includeDoi,
        transactionRef: data.transactionRef,
        notes: data.notes,
      });
      return NextResponse.json({ success: true, invoiceNumber: result.payment.invoiceNumber });
    }

    const forms = {
      copyrightFormReceived: data.copyrightFormReceived,
      undertakingFormReceived: data.undertakingFormReceived,
    };
    await prisma.$transaction(async (tx) => {
      const submission = await tx.submission.findUniqueOrThrow({
        where: { id },
        select: { country: true },
      });
      const currency = currencyForCountry(submission.country);
      // Form flags never touch amount or payment status.
      await tx.submissionPayment.upsert({
        where: { submissionId: id },
        update: forms,
        create: { submissionId: id, currency, amount: calculateApc(currency, false), ...forms },
      });
      await tx.auditLog.create({
        data: {
          actorId: auth.user.sub,
          entityType: "FINANCE",
          entityId: id,
          action: "UPDATE_PAYMENT_FORMS",
          details: forms,
        },
      });
    });
    await notifyAuthor(id, "Publication forms update", "The status of your publication forms was updated.");
    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof PaymentError) {
      return NextResponse.json({ success: false, message: error.message }, { status: error.status });
    }
    console.error("PATCH payment error:", error);
    return NextResponse.json(
      { success: false, message: "Failed to save payment verification." },
      { status: 500 }
    );
  }
}
