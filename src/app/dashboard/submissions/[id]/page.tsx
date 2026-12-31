import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
  ArrowLeft,
  Award,
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  MessageSquare,
  XCircle,
} from "lucide-react";
import { prisma } from "@backend/utils/prisma";
import { getUserSession } from "@backend/auth/user-auth";
import { calculateApc, currencyForCountry } from "@backend/services/fees";
import { getPaymentState } from "@backend/services/payment-state";
import { AuthorRevisionClient } from "@frontend/components/user/AuthorRevisionClient";
import { AuthorProofClient } from "@frontend/components/user/AuthorProofClient";
import { AuthorCopyrightClient } from "@frontend/components/user/AuthorCopyrightClient";

export const dynamic = "force-dynamic";

export default async function AuthorSubmissionDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getUserSession();
  if (!session) redirect("/login");

  const { id } = await params;

  const submission = await prisma.submission.findFirst({
    where: { id, authorUserId: session.sub },
    include: {
      payment: true,
      copyrightDocuments: {
        orderBy: { versionNumber: "desc" },
      },
      decisions: {
        orderBy: { roundNumber: "desc" },
        select: {
          id: true,
          roundNumber: true,
          decision: true,
          decisionLetter: true,
          revisionDueDate: true,
          decidedAt: true,
        },
      },
      reviews: {
        where: { status: "COMPLETED" },
        orderBy: { roundNumber: "desc" },
        select: {
          id: true,
          roundNumber: true,
          recommendation: true,
          commentsForAuthor: true,
          reviewedAt: true,
        },
      },
      notes: {
        where: { visibility: "AUTHOR_VISIBLE" },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          message: true,
          createdAt: true,
        },
      },
    },
  });

  if (!submission) notFound();

  const publishedArticle =
    submission.status === "PUBLISHED"
      ? await prisma.article.findFirst({
          where: { paperId: submission.paperId },
          select: { id: true },
        })
      : null;

  const payment = submission.payment;
  const paymentState = getPaymentState(payment);
  const currency = payment?.currency ?? currencyForCountry(submission.country);
  const amount = payment
    ? Number(payment.amount)
    : calculateApc(currency, false);
  const formattedAmount =
    currency === "INR"
      ? `₹${amount.toLocaleString("en-IN")} INR`
      : `$${amount.toLocaleString("en-US")} USD`;

  const currentCopyright =
    submission.copyrightDocuments.find((d) => d.isCurrent) ??
    submission.copyrightDocuments[0] ??
    null;
  const isCopyrightVerified = currentCopyright
    ? currentCopyright.verificationStatus === "VERIFIED"
    : Boolean(payment?.copyrightFormReceived);

  const isRejected = submission.status === "REJECTED";
  const isAccepted = submission.status === "ACCEPTED";
  const isPublished = submission.status === "PUBLISHED";
  const isAcceptedOrPublished = isAccepted || isPublished;

  type StageState = "completed" | "current" | "pending" | "blocked";
  const stages: { label: string; state: StageState; note: string }[] = [
    {
      label: "Submission Received",
      state: "completed",
      note: submission.submittedAt.toISOString().slice(0, 10),
    },
    {
      label: "Editorial Screening",
      state: ["SUBMITTED", "SCREENING"].includes(submission.status)
        ? "current"
        : "completed",
      note: ["SUBMITTED", "SCREENING"].includes(submission.status)
        ? "In progress"
        : "Completed",
    },
    {
      label: "Peer Review",
      state: ["UNDER_REVIEW", "REVISION_SUBMITTED"].includes(submission.status)
        ? "current"
        : ["REVISION_REQUIRED", "ACCEPTED", "REJECTED", "PUBLISHED"].includes(
              submission.status
            )
          ? "completed"
          : "pending",
      note: ["UNDER_REVIEW", "REVISION_SUBMITTED"].includes(submission.status)
        ? "Under review"
        : ["REVISION_REQUIRED", "ACCEPTED", "REJECTED", "PUBLISHED"].includes(
              submission.status
            )
          ? "Completed"
          : "Pending",
    },
    {
      label: "Editorial Decision",
      state: isRejected
        ? "blocked"
        : isAcceptedOrPublished
          ? "completed"
          : submission.status === "REVISION_REQUIRED"
            ? "current"
            : "pending",
      note: isRejected
        ? "Not accepted"
        : isAcceptedOrPublished
          ? "Accepted"
          : submission.status === "REVISION_REQUIRED"
            ? "Revision requested"
            : "Awaiting decision",
    },
    {
      label: "Payment",
      state: isRejected
        ? "pending"
        : paymentState === "VERIFIED"
          ? "completed"
          : isAcceptedOrPublished
            ? paymentState === "REJECTED"
              ? "blocked"
              : "current"
            : "pending",
      note:
        paymentState === "VERIFIED"
          ? "Verified"
          : isAcceptedOrPublished
            ? paymentState === "UNDER_REVIEW"
              ? "Verifying"
              : paymentState === "REJECTED"
                ? "Action required"
                : "Due"
            : "Locked",
    },
    {
      label: "Copyright Form",
      state: isRejected
        ? "pending"
        : isCopyrightVerified
          ? "completed"
          : isAcceptedOrPublished
            ? currentCopyright?.verificationStatus === "REJECTED"
              ? "blocked"
              : "current"
            : "pending",
      note: isCopyrightVerified
        ? "Verified"
        : currentCopyright
          ? currentCopyright.verificationStatus
          : isAcceptedOrPublished
            ? "Upload required"
            : "Locked",
    },
    {
      label: "Final Publication",
      state: isPublished ? "completed" : "pending",
      note: isPublished ? "Published" : "Pending",
    },
  ];

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6">
      <Link
        href="/dashboard"
        className="liquid-pill inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-white/80 text-sm font-semibold text-navy hover:text-gold-600"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back to My Dashboard</span>
      </Link>

      {/* Manuscript Header */}
      <div className="liquid-glass rounded-2xl p-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-mono font-bold text-gold-700">
            {submission.paperId} • {submission.registrationId} • Round{" "}
            {submission.currentRound}
          </span>
          <span className="liquid-pill px-3 py-0.5 rounded-full text-xs font-bold bg-navy text-gold">
            {submission.status.replace(/_/g, " ")}
          </span>
        </div>
        <h1 className="text-xl sm:text-2xl font-serif font-bold text-navy">
          {submission.title}
        </h1>
        <p className="text-xs text-slate-600">
          {submission.researchArea} | {submission.language} | Submitted{" "}
          {submission.submittedAt.toISOString().slice(0, 10)}
        </p>

        {/* 7-Stage Progress Indicator */}
        <div className="pt-3 border-t border-slate-200/70">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2.5">
            Manuscript Progress
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
            {stages.map((st, idx) => {
              const cls =
                st.state === "completed"
                  ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                  : st.state === "current"
                    ? "bg-navy border-navy text-white"
                    : st.state === "blocked"
                      ? "bg-red-50 border-red-200 text-red-800"
                      : "bg-white/70 border-slate-200 text-slate-500";
              return (
                <div key={st.label} className={`rounded-xl border p-2.5 ${cls}`}>
                  <div className="flex items-center justify-between text-[10px] font-bold">
                    <span>0{idx + 1}</span>
                    {st.state === "completed" ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    ) : st.state === "blocked" ? (
                      <XCircle className="w-3.5 h-3.5 text-red-600" />
                    ) : st.state === "current" ? (
                      <Clock className="w-3.5 h-3.5 text-gold" />
                    ) : null}
                  </div>
                  <p className="text-[11px] font-semibold mt-1 leading-tight">
                    {st.label}
                  </p>
                  <p
                    className={`text-[10px] mt-0.5 ${
                      st.state === "current" ? "text-slate-200" : "opacity-80"
                    }`}
                  >
                    {st.note}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* ACCEPTED: Two Action Cards (Payment + Copyright Transfer) */}
      {isAccepted && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Card 1: Publication Payment */}
          <div className="liquid-glass rounded-2xl p-6 space-y-4 border border-slate-200/80 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-emeraldAction-700">
                    Step 1: Publication Payment
                  </p>
                  <h2 className="text-lg font-serif font-bold text-navy mt-0.5">
                    Article Processing Charge (APC)
                  </h2>
                </div>
                <span
                  className={`px-3 py-1 rounded-full text-xs font-bold border ${
                    paymentState === "VERIFIED"
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                      : paymentState === "REJECTED"
                        ? "bg-red-50 text-red-700 border-red-200"
                        : paymentState === "UNDER_REVIEW"
                          ? "bg-amber-50 text-amber-800 border-amber-200"
                          : "bg-slate-100 text-slate-700 border-slate-200"
                  }`}
                >
                  {paymentState === "AWAITING"
                    ? "Payment Due"
                    : paymentState.replace(/_/g, " ")}
                </span>
              </div>

              <div className="rounded-xl bg-white/80 border border-slate-200 p-4">
                <p className="text-xs text-slate-500">Applicable Amount</p>
                <p className="text-2xl font-serif font-bold text-navy mt-0.5">
                  {formattedAmount}
                </p>
                <p className="text-xs text-slate-600 mt-2 leading-relaxed">
                  {currency === "INR"
                    ? "Indian authors can pay securely via UPI QR/ID on the payment page and upload their UTR reference and screenshot."
                    : "International authors can view remittance instructions and submit payment confirmation on the payment page."}
                </p>
              </div>

              {paymentState === "REJECTED" && payment?.reconciliationNotes && (
                <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-800">
                  <strong>Verification Remarks:</strong>{" "}
                  {payment.reconciliationNotes}
                </div>
              )}
            </div>

            <div className="pt-2 flex flex-wrap gap-2.5">
              {paymentState !== "VERIFIED" ? (
                <Link
                  href={`/dashboard/pay/${submission.id}`}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-emeraldAction hover:bg-emeraldAction-700 text-white text-xs font-semibold transition-colors"
                >
                  <CreditCard className="w-4 h-4" />
                  <span>
                    {paymentState === "REJECTED"
                      ? "Resubmit Payment Proof"
                      : paymentState === "UNDER_REVIEW"
                        ? "View Payment Status"
                        : "Proceed to Payment"}
                  </span>
                </Link>
              ) : (
                payment?.invoiceNumber && (
                  <a
                    href={`/api/payments/${encodeURIComponent(payment.id)}/invoice`}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-navy text-white text-xs font-semibold"
                  >
                    <Download className="w-4 h-4" />
                    <span>Download Invoice ({payment.invoiceNumber})</span>
                  </a>
                )
              )}
            </div>
          </div>

          {/* Card 2: Copyright Transfer Form */}
          <AuthorCopyrightClient
            submissionId={submission.id}
            paperId={submission.paperId}
            paperTitle={submission.title}
            documents={submission.copyrightDocuments.map((d) => ({
              id: d.id,
              versionNumber: d.versionNumber,
              isCurrent: d.isCurrent,
              originalFileName: d.originalFileName,
              fileSizeBytes: d.fileSizeBytes,
              verificationStatus: d.verificationStatus,
              uploadedAt: d.uploadedAt.toISOString(),
              verifiedAt: d.verifiedAt?.toISOString() ?? null,
              rejectionRemarks: d.rejectionRemarks,
            }))}
          />
        </div>
      )}

      {isPublished && publishedArticle && (
        <div className="liquid-glass rounded-2xl p-6 border border-emerald-200 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Award className="w-7 h-7 text-emerald-700 shrink-0" />
            <div>
              <h2 className="text-lg font-serif font-bold text-navy">
                Published in Journal Archive
              </h2>
              <p className="text-xs text-slate-600">
                Your article is live. You can download your published PDF and Certificate of Publication below.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <a
              href={`/api/articles/${encodeURIComponent(publishedArticle.id)}/certificate?authorOrder=1`}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-gold text-white text-xs font-semibold"
            >
              <Award className="w-3.5 h-3.5" />
              <span>Certificate</span>
            </a>
            <a
              href={`/api/articles/${encodeURIComponent(publishedArticle.id)}/download`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-emeraldAction text-white text-xs font-semibold"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Published PDF</span>
            </a>
          </div>
        </div>
      )}

      {submission.status === "REVISION_REQUIRED" && (
        <AuthorRevisionClient
          submissionId={submission.id}
          nextRound={submission.currentRound + 1}
        />
      )}

      {submission.galleyProofUrl && submission.status === "ACCEPTED" && (
        <AuthorProofClient
          submissionId={submission.id}
          paperId={submission.paperId}
          authorProofApproved={submission.authorProofApproved}
          authorProofNotes={submission.authorProofNotes}
        />
      )}

      <div className="liquid-glass rounded-2xl p-6 space-y-4">
        <h2 className="text-lg font-serif font-bold text-navy">
          Editorial Decisions &amp; Anonymized Reviewer Feedback
        </h2>

        {submission.decisions.length === 0 && submission.reviews.length === 0 ? (
          <p className="text-sm text-slate-500">
            Your manuscript is currently undergoing editorial screening / peer
            review.
          </p>
        ) : (
          <div className="space-y-4">
            {submission.decisions.map((d) => (
              <div
                key={d.id}
                className="p-4 rounded-xl bg-white/80 border border-slate-200 space-y-1.5"
              >
                <div className="flex justify-between text-xs font-bold text-navy">
                  <span>
                    Round {d.roundNumber} Decision:{" "}
                    {d.decision.replace(/_/g, " ")}
                  </span>
                  <span className="text-slate-500">
                    {d.decidedAt.toISOString().slice(0, 10)}
                  </span>
                </div>
                <p className="text-sm text-slate-700 whitespace-pre-line">
                  {d.decisionLetter}
                </p>
                {d.revisionDueDate && (
                  <p className="text-xs font-semibold text-gold-700">
                    Revision Deadline:{" "}
                    {d.revisionDueDate.toISOString().slice(0, 10)}
                  </p>
                )}
              </div>
            ))}

            {submission.reviews.map((rev, idx) => (
              <div
                key={rev.id}
                className="p-4 rounded-xl bg-surface border border-slate-200 space-y-1.5"
              >
                <div className="flex items-center justify-between text-xs font-bold text-navy">
                  <span className="inline-flex items-center gap-1.5">
                    <MessageSquare className="w-3.5 h-3.5 text-emeraldAction" />
                    Reviewer #{idx + 1} (Round {rev.roundNumber})
                  </span>
                  {rev.reviewedAt && (
                    <span className="text-slate-500">
                      {rev.reviewedAt.toISOString().slice(0, 10)}
                    </span>
                  )}
                </div>
                <p className="text-sm text-slate-700 whitespace-pre-line">
                  {rev.commentsForAuthor || "No comments provided."}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      {submission.notes.length > 0 && (
        <div className="liquid-glass rounded-2xl p-6 space-y-3">
          <h2 className="text-base font-serif font-bold text-navy">
            Editorial Office Notes
          </h2>
          {submission.notes.map((n) => (
            <div
              key={n.id}
              className="p-3 rounded-lg bg-white/80 border border-slate-200 text-xs text-slate-700"
            >
              <span className="text-slate-400 mr-2">
                {n.createdAt.toISOString().slice(0, 10)}
              </span>
              {n.message}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
