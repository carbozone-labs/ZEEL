import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@backend/utils/prisma";
import { requirePermission } from "@backend/auth/rbac";
import { sendAcceptanceEmail, sendSingleEmail } from "@backend/services/mailer";

const resendSchema = z.union([
  z.object({ emailLogId: z.string().min(1) }),
  z.object({ submissionId: z.string().uuid(), type: z.literal("ACCEPTANCE") }),
]);

export async function POST(request: Request) {
  const auth = await requirePermission("MANUSCRIPTS_MANAGE");
  if ("errorResponse" in auth) return auth.errorResponse;

  const body = await request.json().catch(() => null);
  const parsed = resendSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, message: "Invalid resend request payload." },
      { status: 400 }
    );
  }

  if ("submissionId" in parsed.data) {
    const submission = await prisma.submission.findUnique({
      where: { id: parsed.data.submissionId },
      include: {
        authors: { where: { isCorresponding: true }, take: 1 },
        decisions: {
          where: { decision: "ACCEPT" },
          orderBy: { decidedAt: "desc" },
          take: 1,
        },
      },
    });

    if (!submission) {
      return NextResponse.json(
        { success: false, message: "Submission not found." },
        { status: 404 }
      );
    }

    if (submission.status !== "ACCEPTED") {
      return NextResponse.json(
        { success: false, message: "Acceptance email can only be sent for ACCEPTED papers." },
        { status: 400 }
      );
    }

    const corr = submission.authors[0];
    if (!corr) {
      return NextResponse.json(
        { success: false, message: "No corresponding author email found." },
        { status: 400 }
      );
    }

    const emailResult = await sendAcceptanceEmail({
      submissionId: submission.id,
      paperId: submission.paperId,
      registrationId: submission.registrationId,
      title: submission.title,
      country: submission.country,
      remarks: submission.decisions[0]?.decisionLetter ?? null,
      correspondingAuthorName: corr.fullName,
      correspondingAuthorEmail: corr.email,
      forceResend: true,
    });

    return NextResponse.json({
      success: emailResult.sent,
      emailResult,
      message: emailResult.sent
        ? "Acceptance email sent successfully."
        : emailResult.error || "Email delivery failed.",
    });
  }

  const log = await prisma.emailLog.findUnique({
    where: { id: parsed.data.emailLogId },
  });

  if (!log) {
    return NextResponse.json(
      { success: false, message: "Email log entry not found." },
      { status: 404 }
    );
  }

  if (log.templateKey === "paper_acceptance" && log.submissionId) {
    const submission = await prisma.submission.findUnique({
      where: { id: log.submissionId },
      include: {
        authors: { where: { isCorresponding: true }, take: 1 },
        decisions: {
          where: { decision: "ACCEPT" },
          orderBy: { decidedAt: "desc" },
          take: 1,
        },
      },
    });
    const corr = submission?.authors[0];
    if (submission && corr) {
      const emailResult = await sendAcceptanceEmail({
        submissionId: submission.id,
        paperId: submission.paperId,
        registrationId: submission.registrationId,
        title: submission.title,
        country: submission.country,
        remarks: submission.decisions[0]?.decisionLetter ?? null,
        correspondingAuthorName: corr.fullName,
        correspondingAuthorEmail: corr.email,
        forceResend: true,
      });
      return NextResponse.json({
        success: emailResult.sent,
        emailResult,
        message: emailResult.sent
          ? "Acceptance email resent successfully."
          : emailResult.error || "Resend failed.",
      });
    }
  }

  if (!log.htmlBody) {
    return NextResponse.json(
      { success: false, message: "Original email body is not stored for this legacy log entry." },
      { status: 400 }
    );
  }

  const emailResult = await sendSingleEmail({
    to: log.recipient,
    subject: log.subject,
    html: log.htmlBody,
    templateKey: log.templateKey,
    idempotencyKey: log.idempotencyKey,
    submissionId: log.submissionId ?? undefined,
    paperId: log.paperId ?? undefined,
    forceResend: true,
  });

  return NextResponse.json({
    success: emailResult.sent,
    emailResult,
    message: emailResult.sent
      ? "Email resent successfully."
      : emailResult.error || "Resend failed.",
  });
}
