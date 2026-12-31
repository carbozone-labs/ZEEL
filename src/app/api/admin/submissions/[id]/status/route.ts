import { calculateApc, currencyForCountry } from "@backend/services/fees";
import { NextResponse } from "next/server";
import { prisma } from "@backend/utils/prisma";
import { requirePermission } from "@backend/auth/rbac";
import { statusUpdateSchema } from "@backend/utils/validators";
import {
  sendAcceptanceEmail,
  sendStatusChangeEmail,
  type MailDispatchResult,
} from "@backend/services/mailer";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requirePermission("DECISIONS_ISSUE");
  if ("errorResponse" in auth) return auth.errorResponse;

  const { id } = await context.params;
  const body = await request.json();
  const parsed = statusUpdateSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { success: false, message: "Invalid status payload." },
      { status: 400 }
    );
  }

  try {
    const result = await prisma.$transaction(async (tx) => {
      const current = await tx.submission.findUnique({
        where: { id },
        select: { status: true },
      });
      if (!current) {
        throw new Error("Submission not found.");
      }

      const submission = await tx.submission.update({
        where: { id },
        data: { status: parsed.data.status },
        include: {
          authors: {
            where: { isCorresponding: true },
            take: 1,
          },
        },
      });

      if (parsed.data.status === "ACCEPTED") {
        await tx.submissionPayment.upsert({
          where: { submissionId: id },
          update: {},
          create: {
            submissionId: id,
            currency: currencyForCountry(submission.country),
            amount: calculateApc(currencyForCountry(submission.country), false),
            paymentStatus: "PENDING",
          },
        });
      }

      await tx.auditLog.create({
        data: {
          actorId: auth.user.sub,
          entityType: "SUBMISSION",
          entityId: id,
          action: "UPDATE_STATUS",
          details: {
            previousStatus: current.status,
            status: parsed.data.status,
            remarks: parsed.data.remarks ?? null,
          },
        },
      });

      return { submission, previousStatus: current.status };
    });

    const { submission: updated, previousStatus } = result;
    const corresponding = updated.authors[0];
    let emailResult: MailDispatchResult | null = null;

    if (corresponding && previousStatus !== updated.status) {
      if (updated.status === "ACCEPTED") {
        emailResult = await sendAcceptanceEmail({
          submissionId: updated.id,
          paperId: updated.paperId,
          registrationId: updated.registrationId,
          title: updated.title,
          country: updated.country,
          remarks: parsed.data.remarks,
          correspondingAuthorName: corresponding.fullName,
          correspondingAuthorEmail: corresponding.email,
        });
      } else {
        emailResult = await sendStatusChangeEmail({
          paperId: updated.paperId,
          registrationId: updated.registrationId,
          title: updated.title,
          newStatus: updated.status,
          remarks: parsed.data.remarks,
          correspondingAuthorName: corresponding.fullName,
          correspondingAuthorEmail: corresponding.email,
        });
      }
    }

    return NextResponse.json(
      { success: true, status: updated.status, emailResult },
      { status: 200 }
    );
  } catch (error) {
    console.error("PATCH status error:", error);
    return NextResponse.json(
      { success: false, message: "Failed to update submission status." },
      { status: 500 }
    );
  }
}
