import { NextResponse } from "next/server";
import { prisma } from "@backend/utils/prisma";
import { requirePermission } from "@backend/auth/rbac";
import { uploadPrivateBuffer, verifyFileMagicBytes } from "@backend/integrations/storage";
import { sendGalleyProofReadyEmail } from "@backend/services/mailer";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requirePermission("PUBLICATIONS_MANAGE");
  if ("errorResponse" in auth) return auth.errorResponse;

  const { id } = await context.params;
  const formData = await request.formData();
  const proofFile = formData.get("proofFile");

  if (!(proofFile instanceof File) || proofFile.size === 0) {
    return NextResponse.json(
      { success: false, message: "Attach a valid Galley Proof PDF." },
      { status: 400 }
    );
  }

  const buffer = Buffer.from(await proofFile.arrayBuffer());
  const check = verifyFileMagicBytes(buffer, proofFile.name, ["pdf"]);
  if (!check.valid) {
    return NextResponse.json(
      { success: false, message: check.error },
      { status: 400 }
    );
  }

  const submission = await prisma.submission.findUnique({
    where: { id },
    include: { authors: { where: { isCorresponding: true }, take: 1 } },
  });

  if (!submission) {
    return NextResponse.json(
      { success: false, message: "Submission not found." },
      { status: 404 }
    );
  }

  const uploaded = await uploadPrivateBuffer({
    buffer,
    objectKey: `proofs/${submission.paperId}-proof.pdf`,
    contentType: "application/pdf",
  });

  await prisma.$transaction(async (tx) => {
    await tx.submission.update({
      where: { id: submission.id },
      data: {
        galleyProofUrl: uploaded.url,
        proofSentAt: new Date(),
        authorProofApproved: false,
      },
    });

    await tx.submissionFile.create({
      data: {
        submissionId: submission.id,
        roundNumber: submission.currentRound,
        fileCategory: "GALLEY_PROOF",
        storageKey: uploaded.url,
        safeDownloadName: `${submission.paperId}-GalleyProof.pdf`,
        uploadedByRole: auth.user.role,
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: auth.user.sub,
        entityType: "SUBMISSION",
        entityId: submission.id,
        action: "UPLOAD_GALLEY_PROOF",
        details: { paperId: submission.paperId, storageKey: uploaded.url },
      },
    });
  });

  const corr = submission.authors[0];
  if (corr) {
    await sendGalleyProofReadyEmail({
      to: corr.email,
      authorName: corr.fullName,
      paperId: submission.paperId,
      title: submission.title,
      submissionId: submission.id,
    });
  }

  return NextResponse.json({
    success: true,
    galleyProofUrl: uploaded.url,
    message: "Galley proof uploaded & author notified.",
  });
}
