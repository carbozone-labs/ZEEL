import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@backend/utils/prisma";
import { requirePermission } from "@backend/auth/rbac";
import { resolvePrivateFileDownload } from "@backend/integrations/storage";
import { calculateApc, currencyForCountry } from "@backend/services/fees";
import {
  sendCopyrightRejectedEmail,
  sendCopyrightVerifiedEmail,
} from "@backend/services/mailer";
import { createInAppNotification } from "@backend/services/notifications";

const verifySchema = z.object({
  documentId: z.string().uuid(),
  action: z.enum(["VERIFY", "REJECT"]),
  remarks: z.string().trim().max(2000).optional().or(z.literal("")),
});

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requirePermission("MANUSCRIPTS_MANAGE");
  if ("errorResponse" in auth) return auth.errorResponse;

  const { id } = await context.params;
  const { searchParams } = new URL(request.url);
  const docId = searchParams.get("docId");

  const doc = docId
    ? await prisma.copyrightDocument.findFirst({
        where: { id: docId, submissionId: id },
      })
    : await prisma.copyrightDocument.findFirst({
        where: { submissionId: id, isCurrent: true },
        orderBy: { uploadedAt: "desc" },
      });

  if (!doc) {
    return NextResponse.json(
      { success: false, message: "Copyright document not found." },
      { status: 404 }
    );
  }

  const resolved = await resolvePrivateFileDownload(doc.storageKey);
  if (resolved.mode === "redirect") {
    return NextResponse.redirect(resolved.url);
  }

  return new NextResponse(new Uint8Array(resolved.buffer), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${doc.originalFileName}"`,
      "Cache-Control": "no-store",
    },
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requirePermission("MANUSCRIPTS_MANAGE");
  if ("errorResponse" in auth) return auth.errorResponse;

  const { id } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = verifySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, message: "Invalid copyright verification payload." },
      { status: 400 }
    );
  }

  if (parsed.data.action === "REJECT" && !parsed.data.remarks?.trim()) {
    return NextResponse.json(
      { success: false, message: "Please provide rejection remarks so the author knows what to fix." },
      { status: 400 }
    );
  }

  const isVerify = parsed.data.action === "VERIFY";

  try {
    const result = await prisma.$transaction(async (tx) => {
      const submission = await tx.submission.findUnique({
        where: { id },
        include: {
          authors: { where: { isCorresponding: true }, take: 1 },
        },
      });
      if (!submission) {
        throw new Error("Submission not found.");
      }

      const doc = await tx.copyrightDocument.findFirst({
        where: { id: parsed.data.documentId, submissionId: id },
      });
      if (!doc) {
        throw new Error("Copyright document not found.");
      }

      const updatedDoc = await tx.copyrightDocument.update({
        where: { id: doc.id },
        data: {
          verificationStatus: isVerify ? "VERIFIED" : "REJECTED",
          verifiedAt: new Date(),
          verifiedById: auth.user.sub,
          rejectionRemarks: isVerify ? null : parsed.data.remarks?.trim() || null,
        },
      });

      const currency = currencyForCountry(submission.country);
      await tx.submissionPayment.upsert({
        where: { submissionId: id },
        update: { copyrightFormReceived: isVerify },
        create: {
          submissionId: id,
          currency,
          amount: calculateApc(currency, false),
          copyrightFormReceived: isVerify,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: auth.user.sub,
          entityType: "SUBMISSION",
          entityId: id,
          action: isVerify ? "VERIFY_COPYRIGHT" : "REJECT_COPYRIGHT",
          details: {
            documentId: doc.id,
            versionNumber: doc.versionNumber,
            remarks: parsed.data.remarks?.trim() || null,
          },
        },
      });

      return { submission, updatedDoc };
    });

    const { submission, updatedDoc } = result;
    const corr = submission.authors[0];
    if (corr) {
      if (isVerify) {
        await sendCopyrightVerifiedEmail({
          to: corr.email,
          authorName: corr.fullName,
          paperId: submission.paperId,
          submissionId: submission.id,
          documentId: updatedDoc.id,
        });
      } else {
        await sendCopyrightRejectedEmail({
          to: corr.email,
          authorName: corr.fullName,
          paperId: submission.paperId,
          submissionId: submission.id,
          documentId: updatedDoc.id,
          remarks: parsed.data.remarks?.trim() || "Please re-upload a clearly signed PDF.",
        });
      }
    }

    if (submission.authorUserId) {
      await createInAppNotification({
        recipientType: "AUTHOR",
        authorUserId: submission.authorUserId,
        title: isVerify
          ? `Copyright Verified: ${submission.paperId}`
          : `Copyright Form Rejected: ${submission.paperId}`,
        message: isVerify
          ? `Your Copyright Transfer Form for "${submission.title}" has been verified.`
          : `Your Copyright Transfer Form was rejected: ${parsed.data.remarks}. Please upload a revised PDF.`,
        linkUrl: `/dashboard/submissions/${submission.id}`,
      });
    }

    return NextResponse.json({
      success: true,
      verificationStatus: updatedDoc.verificationStatus,
      message: isVerify
        ? "Copyright document marked as Verified."
        : "Copyright document rejected and author notified.",
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to update copyright status.";
    return NextResponse.json({ success: false, message }, { status: 400 });
  }
}
