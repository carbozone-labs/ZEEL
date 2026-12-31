import crypto from "crypto";
import { NextResponse } from "next/server";
import { prisma } from "@backend/utils/prisma";
import { getUserSession } from "@backend/auth/user-auth";
import { getJournalConfig } from "@backend/data/journal-data";
import { generateCopyrightFormPdf } from "@backend/services/copyright-pdf";
import {
  resolvePrivateFileDownload,
  uploadPrivateBuffer,
  verifyFileMagicBytes,
} from "@backend/integrations/storage";
import { sendCopyrightSubmittedEmail } from "@backend/services/mailer";
import { notifyEditorialStaff } from "@backend/services/notifications";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getUserSession();
  if (!session) {
    return NextResponse.json(
      { success: false, message: "Author authentication required." },
      { status: 401 }
    );
  }

  const { id } = await context.params;
  const { searchParams } = new URL(request.url);
  const download = searchParams.get("download") || "template";
  const docId = searchParams.get("docId");

  const submission = await prisma.submission.findFirst({
    where: { id, authorUserId: session.sub },
    include: {
      authors: { orderBy: { authorOrder: "asc" } },
      copyrightDocuments: { orderBy: { uploadedAt: "desc" } },
    },
  });

  if (!submission) {
    return NextResponse.json(
      { success: false, message: "Submission not found." },
      { status: 404 }
    );
  }

  if (download === "template") {
    const config = await getJournalConfig();
    const pdfBytes = await generateCopyrightFormPdf({
      journalTitle: config.journalTitle,
      paperId: submission.paperId,
      registrationId: submission.registrationId,
      title: submission.title,
      authors: submission.authors,
      contactEmail: config.contactEmail,
    });

    return new NextResponse(new Uint8Array(pdfBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="Copyright-Transfer-Form-${submission.paperId}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  }

  const targetDoc = docId
    ? submission.copyrightDocuments.find((d) => d.id === docId)
    : submission.copyrightDocuments.find((d) => d.isCurrent) ??
      submission.copyrightDocuments[0];

  if (!targetDoc) {
    return NextResponse.json(
      { success: false, message: "No uploaded copyright document found." },
      { status: 404 }
    );
  }

  const resolved = await resolvePrivateFileDownload(targetDoc.storageKey);
  if (resolved.mode === "redirect") {
    return NextResponse.redirect(resolved.url);
  }

  return new NextResponse(new Uint8Array(resolved.buffer), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${targetDoc.originalFileName}"`,
      "Cache-Control": "no-store",
    },
  });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getUserSession();
  if (!session) {
    return NextResponse.json(
      { success: false, message: "Author authentication required." },
      { status: 401 }
    );
  }

  const { id } = await context.params;
  const submission = await prisma.submission.findFirst({
    where: { id: id, authorUserId: session.sub },
    include: {
      authors: { where: { isCorresponding: true }, take: 1 },
      copyrightDocuments: {
        orderBy: { versionNumber: "desc" },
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
      {
        success: false,
        message: "Copyright form upload is only available for ACCEPTED manuscripts.",
      },
      { status: 400 }
    );
  }

  const currentDoc = submission.copyrightDocuments[0];
  if (currentDoc?.isCurrent && currentDoc.verificationStatus === "VERIFIED") {
    return NextResponse.json(
      {
        success: false,
        message: "Your copyright form has already been verified by the Editorial Office.",
      },
      { status: 400 }
    );
  }

  const formData = await request.formData();
  const file = formData.get("file");

  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json(
      { success: false, message: "Please select a signed PDF file to upload." },
      { status: 400 }
    );
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const check = verifyFileMagicBytes(buffer, file.name, ["pdf"]);
  if (!check.valid) {
    return NextResponse.json(
      { success: false, message: check.error },
      { status: 400 }
    );
  }

  const nextVersion = (currentDoc?.versionNumber ?? 0) + 1;
  const year = new Date().getUTCFullYear();
  const safePaperId = submission.paperId.replace(/[^a-zA-Z0-9_-]/g, "_");
  const objectKey = `copyright-forms/${year}/${safePaperId}-v${nextVersion}-${crypto.randomUUID()}.pdf`;

  const uploaded = await uploadPrivateBuffer({
    buffer,
    objectKey,
    contentType: "application/pdf",
  });

  const safeOriginalName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120);

  const created = await prisma.$transaction(async (tx) => {
    await tx.copyrightDocument.updateMany({
      where: { submissionId: submission.id, isCurrent: true },
      data: { isCurrent: false },
    });

    const doc = await tx.copyrightDocument.create({
      data: {
        submissionId: submission.id,
        versionNumber: nextVersion,
        isCurrent: true,
        storageKey: uploaded.url,
        originalFileName: safeOriginalName || `${safePaperId}-copyright-v${nextVersion}.pdf`,
        fileSizeBytes: buffer.length,
        uploadStatus: "UPLOADED",
        verificationStatus: "PENDING",
        uploadedByAuthorId: session.sub,
      },
    });

    // Ensure upload alone does NOT mark copyrightFormReceived = true
    await tx.submissionPayment.updateMany({
      where: { submissionId: submission.id },
      data: { copyrightFormReceived: false },
    });

    return doc;
  });

  const corr = submission.authors[0];
  if (corr) {
    await sendCopyrightSubmittedEmail({
      to: corr.email,
      authorName: corr.fullName,
      paperId: submission.paperId,
      submissionId: submission.id,
      fileName: created.originalFileName,
      versionNumber: created.versionNumber,
    }).catch((err) => console.error("[Copyright] Submission email failed:", err));
  }

  await notifyEditorialStaff({
    title: `Copyright Form Uploaded: ${submission.paperId}`,
    message: `Author uploaded ${created.originalFileName} (v${created.versionNumber}). Verify in submission detail.`,
    linkUrl: `/admin/submissions/${encodeURIComponent(submission.id)}`,
  });

  return NextResponse.json(
    {
      success: true,
      message: "Signed Copyright Transfer Form uploaded and awaiting Editorial Office verification.",
      document: {
        id: created.id,
        versionNumber: created.versionNumber,
        originalFileName: created.originalFileName,
        verificationStatus: created.verificationStatus,
        uploadedAt: created.uploadedAt.toISOString(),
      },
    },
    { status: 201 }
  );
}
