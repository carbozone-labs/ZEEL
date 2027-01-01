"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  Award,
  CheckCircle2,
  Clock,
  Download,
  FileCheck2,
  FileCode,
  FileText,
  Gavel,
  Mail,
  RefreshCw,
  Shield,
  Upload,
  UserCheck,
  UserPlus,
  Users,
  X,
  XCircle,
} from "lucide-react";
import type { UserRole } from "@prisma/client";

const PUBLIC_SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL || "https://zeel-journal.info"
).replace(/\/$/, "");

interface IssueOption {
  id: string;
  label: string;
}

interface ReviewerOption {
  id: string;
  fullName: string;
  email: string;
  specialization: string | null;
  expertiseKeywords: string[];
}

interface EditorOption {
  id: string;
  fullName: string;
  role: UserRole;
}

interface CopyrightDocItem {
  id: string;
  versionNumber: number;
  isCurrent: boolean;
  originalFileName: string;
  fileSizeBytes: number;
  verificationStatus: "PENDING" | "VERIFIED" | "REJECTED";
  uploadedAt: string;
  verifiedAt: string | null;
  verifiedByName: string | null;
  rejectionRemarks: string | null;
}

interface AcceptanceEmailLogItem {
  id: string;
  recipient: string;
  status: "QUEUED" | "SENT" | "FAILED";
  provider: "SMTP" | "RESEND";
  errorMessage: string | null;
  sentAt: string | null;
  createdAt: string;
}

interface SubmissionDetailProps {
  userRole: UserRole;
  publishedArticleId: string | null;
  acceptanceEmailLog: AcceptanceEmailLogItem | null;
  submission: {
    id: string;
    paperId: string;
    registrationId: string;
    handlingEditorId: string | null;
    currentRound: number;
    title: string;
    researchArea: string;
    language: string;
    status: string;
    submittedAt: string;
    galleyProofUrl?: string | null;
    authorProofApproved?: boolean;
    authorProofNotes?: string | null;
    manuscriptFileUrl: string;
    plagiarismReportUrl: string | null;
    aiReportUrl: string | null;
    addressLine1: string;
    addressLine2: string | null;
    city: string;
    state: string;
    country: string;
    pincode: string;
    authors: {
      id: string;
      authorOrder: number;
      isCorresponding: boolean;
      fullName: string;
      designation: string;
      institution: string;
      email: string;
      mobile: string;
    }[];
    files: {
      id: string;
      roundNumber: number;
      fileCategory: string;
      safeDownloadName: string;
      uploadedByRole: string;
      uploadedAt: string;
    }[];
    reviews: {
      id: string;
      roundNumber: number;
      invitationStatus: string;
      conflictDeclared: boolean;
      dueDate: string;
      status: string;
      recommendation: string | null;
      comments: string | null;
      commentsForAuthor: string | null;
      confidentialCommentsForEditor: string | null;
      scores: Record<string, number> | null;
      reviewer: { fullName: string; email: string };
    }[];
    decisions: {
      id: string;
      roundNumber: number;
      decision: string;
      decisionLetter: string;
      revisionDueDate: string | null;
      decidedAt: string;
      decidedByName: string;
    }[];
    notes: {
      id: string;
      visibility: string;
      message: string;
      createdAt: string;
      authorName: string;
    }[];
    payment: {
      currency: "INR" | "USD";
      amount: string;
      transactionRef: string | null;
      paymentStatus: string;
      copyrightFormReceived: boolean;
      undertakingFormReceived: boolean;
    } | null;
    copyrightDocuments: CopyrightDocItem[];
  };
  reviewers: ReviewerOption[];
  editors: EditorOption[];
  issues: IssueOption[];
}

export function SubmissionDetailClient({
  userRole,
  publishedArticleId,
  acceptanceEmailLog,
  submission,
  reviewers,
  editors,
  issues,
}: SubmissionDetailProps) {
  const router = useRouter();
  const isEditor = userRole !== "REVIEWER";

  const [banner, setBanner] = useState<{
    type: "success" | "error" | "info";
    text: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  // Screening
  const [handlingEditorId, setHandlingEditorId] = useState(
    submission.handlingEditorId ?? editors[0]?.id ?? ""
  );
  const [screeningNote, setScreeningNote] = useState("");
  const [noteVisibility, setNoteVisibility] = useState<
    "INTERNAL_ONLY" | "AUTHOR_VISIBLE"
  >("INTERNAL_ONLY");
  const [blindedFile, setBlindedFile] = useState<File | null>(null);

  // Peer Review Modal
  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [addReviewerOpen, setAddReviewerOpen] = useState(false);
  const [expertiseFilter, setExpertiseFilter] = useState("");
  const filteredReviewers = reviewers.filter((r) => {
    if (!expertiseFilter.trim()) return true;
    const q = expertiseFilter.toLowerCase();
    return (
      r.fullName.toLowerCase().includes(q) ||
      r.email.toLowerCase().includes(q) ||
      (r.specialization || "").toLowerCase().includes(q) ||
      r.expertiseKeywords.some((k) => k.toLowerCase().includes(q))
    );
  });
  const [selectedReviewerId, setSelectedReviewerId] = useState(
    reviewers[0]?.id ?? ""
  );
  const [inviteRound, setInviteRound] = useState(
    String(submission.currentRound)
  );
  const [inviteDueDate, setInviteDueDate] = useState(
    new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
  );

  // Editorial Decision
  const [decisionType, setDecisionType] = useState<
    "ACCEPT" | "MINOR_REVISION" | "MAJOR_REVISION" | "REJECT" | "MOVE_TO_REVIEW"
  >("ACCEPT");
  const [decisionLetter, setDecisionLetter] = useState("");
  const [revisionDueDate, setRevisionDueDate] = useState("");

  // Payment & Forms
  const [transactionRef, setTransactionRef] = useState("");
  const [offlineNotes, setOfflineNotes] = useState("");
  const [offlineDoi, setOfflineDoi] = useState(false);
  const [undertakingOk, setUndertakingOk] = useState(
    submission.payment?.undertakingFormReceived ?? false
  );
  const [copyrightRemarks, setCopyrightRemarks] = useState("");

  // Publication & Proof
  const [targetIssueId, setTargetIssueId] = useState(issues[0]?.id ?? "");
  const [serialNumber, setSerialNumber] = useState("1");
  const [finalAbstract, setFinalAbstract] = useState("");
  const [keywords, setKeywords] = useState("");
  const [pageRange, setPageRange] = useState("1–10");
  const [doi, setDoi] = useState("");
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [adminOverride, setAdminOverride] = useState(false);

  const selectedReviewer = reviewers.find((r) => r.id === selectedReviewerId);
  const isDuplicateInRound = submission.reviews.some(
    (r) =>
      r.roundNumber === Number(inviteRound) &&
      reviewers.find((rev) => rev.id === selectedReviewerId)?.email ===
        r.reviewer.email
  );

  const currentCopyright =
    submission.copyrightDocuments.find((d) => d.isCurrent) ??
    submission.copyrightDocuments[0] ??
    null;

  const isCopyrightVerified = currentCopyright
    ? currentCopyright.verificationStatus === "VERIFIED"
    : Boolean(submission.payment?.copyrightFormReceived);

  const isPaymentVerified = submission.payment?.paymentStatus === "VERIFIED";

  const canUnlockPublish =
    submission.status === "ACCEPTED" &&
    isPaymentVerified &&
    isCopyrightVerified &&
    Boolean(submission.payment?.undertakingFormReceived);

  // Workflow Timeline State
  type StageState = "completed" | "current" | "pending" | "blocked";
  const isRejected = submission.status === "REJECTED";
  const isPublished = submission.status === "PUBLISHED";
  const isAcceptedOrPublished =
    submission.status === "ACCEPTED" || isPublished;
  const hasReviewActivity =
    submission.reviews.length > 0 ||
    [
      "UNDER_REVIEW",
      "REVISION_REQUIRED",
      "REVISION_SUBMITTED",
      "ACCEPTED",
      "REJECTED",
      "PUBLISHED",
    ].includes(submission.status);
  const hasDecision =
    submission.decisions.length > 0 ||
    ["REVISION_REQUIRED", "ACCEPTED", "REJECTED", "PUBLISHED"].includes(
      submission.status
    );

  const timelineStages: { label: string; state: StageState; detail: string }[] = [
    {
      label: "Submission Received",
      state: "completed",
      detail: submission.submittedAt.slice(0, 10),
    },
    {
      label: "Editorial Screening",
      state:
        submission.status === "SUBMITTED" || submission.status === "SCREENING"
          ? "current"
          : "completed",
      detail:
        submission.status === "SUBMITTED"
          ? "Awaiting screening"
          : "Screened",
    },
    {
      label: "Peer Review",
      state:
        submission.status === "UNDER_REVIEW" ||
        submission.status === "REVISION_SUBMITTED"
          ? "current"
          : hasReviewActivity
            ? "completed"
            : "pending",
      detail: `${submission.reviews.filter((r) => r.status === "COMPLETED").length}/${submission.reviews.length} reviews`,
    },
    {
      label: "Editorial Decision",
      state: isRejected
        ? "blocked"
        : isAcceptedOrPublished
          ? "completed"
          : submission.status === "REVISION_REQUIRED"
            ? "current"
            : hasDecision
              ? "completed"
              : "pending",
      detail: isRejected
        ? "Rejected"
        : isAcceptedOrPublished
          ? "Accepted"
          : submission.status === "REVISION_REQUIRED"
            ? "Revision Required"
            : "Pending",
    },
    {
      label: "Payment",
      state: isRejected
        ? "pending"
        : isPaymentVerified
          ? "completed"
          : isAcceptedOrPublished
            ? submission.payment?.paymentStatus === "FAILED"
              ? "blocked"
              : "current"
            : "pending",
      detail: isPaymentVerified
        ? "Verified"
        : isAcceptedOrPublished
          ? submission.payment?.paymentStatus ?? "Pending"
          : "Locked",
    },
    {
      label: "Copyright Verification",
      state: isRejected
        ? "pending"
        : isCopyrightVerified
          ? "completed"
          : isAcceptedOrPublished
            ? currentCopyright?.verificationStatus === "REJECTED"
              ? "blocked"
              : "current"
            : "pending",
      detail: isCopyrightVerified
        ? "Verified"
        : currentCopyright
          ? currentCopyright.verificationStatus
          : isAcceptedOrPublished
            ? "Awaiting upload"
            : "Locked",
    },
    {
      label: "Publication",
      state: isPublished
        ? "completed"
        : canUnlockPublish
          ? "current"
          : "pending",
      detail: isPublished
        ? "Published"
        : canUnlockPublish
          ? "Ready to publish"
          : "Pending",
    },
  ];

  async function saveScreening(
    status?: "SCREENING" | "UNDER_REVIEW" | "REJECTED"
  ) {
    setBusy(true);
    setBanner(null);
    const res = await fetch(
      `/api/admin/submissions/${submission.id}/screening`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          handlingEditorId,
          status,
          note: screeningNote,
          noteVisibility,
        }),
      }
    );
    const data = await res.json();
    setBusy(false);
    setBanner({
      type: data.success ? "success" : "error",
      text: data.success ? "Screening & handling editor saved." : data.message,
    });
    setScreeningNote("");
    router.refresh();
  }

  async function uploadManualBlindedCopy(e: React.FormEvent) {
    e.preventDefault();
    if (!blindedFile) return;
    setBusy(true);
    setBanner(null);
    const fd = new FormData();
    fd.append("file", blindedFile);
    const res = await fetch(
      `/api/admin/submissions/${submission.id}/blinded-copy`,
      { method: "POST", body: fd }
    );
    const data = await res.json();
    setBusy(false);
    setBanner({
      type: data.success ? "success" : "error",
      text: data.success ? "Blinded review copy uploaded." : data.message,
    });
    setBlindedFile(null);
    router.refresh();
  }

  async function assignReviewer() {
    if (!selectedReviewerId || isDuplicateInRound) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch(`/api/admin/submissions/${submission.id}/assign`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reviewerId: selectedReviewerId,
          roundNumber: Number(inviteRound),
          dueDate: inviteDueDate,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        setAssignModalOpen(false);
        setBanner(
          data.emailSent === false
            ? {
                type: "error",
                text: `Reviewer assigned, but invitation email failed: ${data.emailError || "Check Email Activity logs."}`,
              }
            : {
                type: "success",
                text: "Reviewer assigned and invitation email dispatched.",
              }
        );
        router.refresh();
      } else {
        setBanner({
          type: "error",
          text: data.message || "Failed to assign reviewer.",
        });
      }
    } catch {
      setBanner({
        type: "error",
        text: "Network error while assigning reviewer. Please refresh and check.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function addReviewer(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    const values = Object.fromEntries(new FormData(e.currentTarget));
    const keywordsArr =
      typeof values.expertiseKeywords === "string" && values.expertiseKeywords.trim()
        ? values.expertiseKeywords
            .split(",")
            .map((k) => k.trim())
            .filter(Boolean)
        : [];
    const res = await fetch("/api/admin/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...values,
        expertiseKeywords: keywordsArr,
        role: "REVIEWER",
      }),
    });
    const data = await res.json();
    setBusy(false);
    if (data.success) {
      window.location.reload();
    } else {
      setBanner({
        type: "error",
        text: data.message || "Could not add reviewer.",
      });
    }
  }

  async function issueDecision(e: React.FormEvent) {
    e.preventDefault();
    if (
      decisionType === "ACCEPT" &&
      !window.confirm(
        "Confirm ACCEPT decision? This will mark the paper ACCEPTED and automatically send the official acceptance email with payment & copyright instructions to the corresponding author."
      )
    ) {
      return;
    }
    setBusy(true);
    setBanner(null);
    const res = await fetch(
      `/api/admin/submissions/${submission.id}/decision`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          decision: decisionType,
          decisionLetter,
          revisionDueDate,
        }),
      }
    );
    const data = await res.json();
    setBusy(false);
    if (data.success) {
      setDecisionLetter("");
      if (data.decision === "ACCEPT" && data.emailResult && !data.emailResult.sent) {
        setBanner({
          type: "error",
          text: `Paper marked ACCEPTED, but acceptance email failed: ${data.emailResult.error || "Unknown error"}. Use the Resend button below.`,
        });
      } else {
        setBanner({
          type: "success",
          text: `Decision ${data.decision.replace(/_/g, " ")} recorded & author notified.`,
        });
      }
      router.refresh();
    } else {
      setBanner({
        type: "error",
        text: data.message || "Failed to issue decision.",
      });
    }
  }

  async function resendAcceptanceEmail() {
    setBusy(true);
    setBanner(null);
    const res = await fetch("/api/admin/emails/resend", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ submissionId: submission.id, type: "ACCEPTANCE" }),
    });
    const data = await res.json();
    setBusy(false);
    setBanner({
      type: data.success ? "success" : "error",
      text: data.message || (data.success ? "Acceptance email sent." : "Email failed."),
    });
    router.refresh();
  }

  async function handleCopyrightAction(action: "VERIFY" | "REJECT") {
    if (!currentCopyright) return;
    if (action === "REJECT" && !copyrightRemarks.trim()) {
      setBanner({
        type: "error",
        text: "Please enter rejection remarks before rejecting the copyright document.",
      });
      return;
    }
    setBusy(true);
    setBanner(null);
    const res = await fetch(
      `/api/admin/submissions/${submission.id}/copyright`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          documentId: currentCopyright.id,
          action,
          remarks: copyrightRemarks,
        }),
      }
    );
    const data = await res.json();
    setBusy(false);
    setBanner({
      type: data.success ? "success" : "error",
      text: data.message || "Copyright status updated.",
    });
    if (data.success) setCopyrightRemarks("");
    router.refresh();
  }

  async function saveUndertakingFlag() {
    setBusy(true);
    setBanner(null);
    const res = await fetch(
      `/api/admin/submissions/${submission.id}/payment`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "FORMS",
          copyrightFormReceived: isCopyrightVerified,
          undertakingFormReceived: undertakingOk,
        }),
      }
    );
    const data = await res.json();
    setBusy(false);
    setBanner({
      type: data.success ? "success" : "error",
      text: data.success ? "Undertaking form status saved." : data.message,
    });
    router.refresh();
  }

  async function recordOfflinePayment() {
    if (
      !window.confirm(
        "Mark this manuscript as PAID? Only do this after confirming the funds in the journal account."
      )
    ) {
      return;
    }
    setBusy(true);
    setBanner(null);
    const res = await fetch(
      `/api/admin/submissions/${submission.id}/payment`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "RECORD_OFFLINE",
          includeDoi: offlineDoi,
          transactionRef,
          notes: offlineNotes,
        }),
      }
    );
    const data = await res.json();
    setBusy(false);
    setBanner({
      type: data.success ? "success" : "error",
      text: data.success
        ? "Offline payment recorded and invoice issued."
        : data.message,
    });
    router.refresh();
  }

  async function uploadGalleyProof(e: React.FormEvent) {
    e.preventDefault();
    if (!proofFile) return;
    setBusy(true);
    setBanner(null);
    const fd = new FormData();
    fd.append("proofFile", proofFile);
    const res = await fetch(
      `/api/admin/submissions/${submission.id}/galley-proof`,
      { method: "POST", body: fd }
    );
    const data = await res.json();
    setBusy(false);
    setBanner({
      type: data.success ? "success" : "error",
      text: data.message || "Galley proof uploaded.",
    });
    setProofFile(null);
    router.refresh();
  }

  async function handlePublish(e: React.FormEvent) {
    e.preventDefault();
    if (!pdfFile) {
      setBanner({
        type: "error",
        text: "Please attach the final typeset PDF.",
      });
      return;
    }
    setBusy(true);
    setBanner(null);

    const formData = new FormData();
    formData.append(
      "payload",
      JSON.stringify({
        issueId: targetIssueId,
        serialNumber: Number(serialNumber),
        abstract: finalAbstract,
        keywords,
        pageRange,
        doi,
      })
    );
    formData.append("pdfFile", pdfFile);
    if (adminOverride) {
      formData.append("adminOverride", "true");
    }

    const res = await fetch(
      `/api/admin/submissions/${submission.id}/publish`,
      { method: "POST", body: formData }
    );
    const data = await res.json();
    setBusy(false);
    if (data.success) {
      setBanner({
        type: "success",
        text: `Article ${data.paperId} published successfully!`,
      });
      router.refresh();
    } else {
      setBanner({
        type: "error",
        text: data.message || "Publish failed.",
      });
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/admin/submissions"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-navy hover:text-gold-600"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Manuscripts</span>
        </Link>
        <span className="px-3 py-1 rounded-full text-xs font-bold bg-navy text-gold">
          {submission.status.replace(/_/g, " ")}
        </span>
      </div>

      {banner && (
        <div
          role="alert"
          className={`p-4 rounded-xl border text-sm font-medium flex items-center justify-between gap-3 ${
            banner.type === "error"
              ? "bg-red-50 border-red-200 text-red-800"
              : banner.type === "success"
                ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                : "bg-amber-50 border-amber-200 text-amber-800"
          }`}
        >
          <span>{banner.text}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-xs opacity-70 hover:opacity-100"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Visual Workflow Timeline */}
      <section className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
        <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-4">
          Editorial &amp; Publication Workflow
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
          {timelineStages.map((stage, idx) => {
            const badgeStyle =
              stage.state === "completed"
                ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                : stage.state === "current"
                  ? "bg-navy text-white border-navy shadow-sm"
                  : stage.state === "blocked"
                    ? "bg-red-50 border-red-200 text-red-800"
                    : "bg-slate-50 border-slate-200 text-slate-500";
            return (
              <div
                key={stage.label}
                className={`rounded-lg border p-3 flex flex-col justify-between ${badgeStyle}`}
              >
                <div className="flex items-center justify-between gap-1 text-[11px] font-bold">
                  <span>0{idx + 1}</span>
                  {stage.state === "completed" ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  ) : stage.state === "blocked" ? (
                    <XCircle className="w-3.5 h-3.5 text-red-600" />
                  ) : stage.state === "current" ? (
                    <Clock className="w-3.5 h-3.5 text-gold" />
                  ) : null}
                </div>
                <p className="text-xs font-semibold mt-1.5 leading-tight">
                  {stage.label}
                </p>
                <p
                  className={`text-[11px] mt-1 ${
                    stage.state === "current" ? "text-slate-200" : "opacity-80"
                  }`}
                >
                  {stage.detail}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Acceptance Email Status Banner (when ACCEPTED or PUBLISHED) */}
      {isEditor && isAcceptedOrPublished && (
        <section
          className={`rounded-xl border p-4 flex flex-wrap items-center justify-between gap-3 ${
            acceptanceEmailLog?.status === "SENT"
              ? "bg-emerald-50/70 border-emerald-200"
              : "bg-amber-50 border-amber-200"
          }`}
        >
          <div className="flex items-start gap-3">
            <Mail
              className={`w-5 h-5 mt-0.5 ${
                acceptanceEmailLog?.status === "SENT"
                  ? "text-emerald-700"
                  : "text-amber-700"
              }`}
            />
            <div className="text-sm">
              <p className="font-bold text-navy">
                Acceptance Email Status:{" "}
                {acceptanceEmailLog?.status === "SENT"
                  ? "Sent"
                  : acceptanceEmailLog?.status === "FAILED"
                    ? "Delivery Failed"
                    : "Not Recorded"}
              </p>
              {acceptanceEmailLog ? (
                <p className="text-xs text-slate-600 mt-0.5">
                  To: {acceptanceEmailLog.recipient} · Provider:{" "}
                  {acceptanceEmailLog.provider}
                  {acceptanceEmailLog.sentAt
                    ? ` · Sent: ${acceptanceEmailLog.sentAt.slice(0, 19).replace("T", " ")}`
                    : ""}
                  {acceptanceEmailLog.errorMessage
                    ? ` · Error: ${acceptanceEmailLog.errorMessage}`
                    : ""}
                </p>
              ) : (
                <p className="text-xs text-slate-600 mt-0.5">
                  No acceptance email log found for this submission yet.
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={resendAcceptanceEmail}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-navy hover:bg-navy-600 text-white text-xs font-semibold disabled:opacity-50"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>
              {acceptanceEmailLog?.status === "SENT"
                ? "Resend Acceptance Email"
                : "Send / Retry Acceptance Email"}
            </span>
          </button>
        </section>
      )}

      {/* SECTION A: Manuscript Information */}
      <section className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <span className="text-xs font-mono font-bold text-gold-700">
              {submission.paperId} • {submission.registrationId} • Round{" "}
              {submission.currentRound}
            </span>
            <h1 className="text-xl sm:text-2xl font-serif font-bold text-navy mt-1">
              {submission.title}
            </h1>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
          <div>
            <p className="text-xs text-slate-500 uppercase font-semibold">
              Research Area
            </p>
            <p className="font-medium text-navy mt-0.5">
              {submission.researchArea}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500 uppercase font-semibold">
              Language
            </p>
            <p className="font-medium text-navy mt-0.5">
              {submission.language}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500 uppercase font-semibold">
              Submitted Date
            </p>
            <p className="font-medium text-navy mt-0.5">
              {submission.submittedAt.slice(0, 10)}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500 uppercase font-semibold">
              Current Status
            </p>
            <p className="font-semibold text-navy mt-0.5">
              {submission.status.replace(/_/g, " ")}
            </p>
          </div>
        </div>

        {/* Manuscript Files */}
        <div className="pt-2 space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Manuscript &amp; Screening Documents
          </h3>
          <div className="flex flex-wrap gap-2.5">
            {isEditor && (
              <>
                <a
                  href={`/api/admin/files?submissionId=${encodeURIComponent(submission.id)}&key=${encodeURIComponent(submission.manuscriptFileUrl)}`}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-navy"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Original Manuscript</span>
                </a>
                {submission.plagiarismReportUrl && (
                  <a
                    href={`/api/admin/files?submissionId=${encodeURIComponent(submission.id)}&key=${encodeURIComponent(submission.plagiarismReportUrl)}`}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-navy"
                  >
                    <FileCheck2 className="w-3.5 h-3.5 text-emeraldAction" />
                    <span>Plagiarism Report</span>
                  </a>
                )}
                {submission.aiReportUrl && (
                  <a
                    href={`/api/admin/files?submissionId=${encodeURIComponent(submission.id)}&key=${encodeURIComponent(submission.aiReportUrl)}`}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-navy"
                  >
                    <FileText className="w-3.5 h-3.5 text-gold-700" />
                    <span>AI Report</span>
                  </a>
                )}
              </>
            )}

            {submission.files
              .filter((f) =>
                isEditor ? true : f.fileCategory === "BLINDED_REVIEW_COPY"
              )
              .map((f) => (
                <a
                  key={f.id}
                  href={`/api/admin/files?fileId=${encodeURIComponent(f.id)}`}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>
                    {f.fileCategory.replace(/_/g, " ")} (R{f.roundNumber})
                  </span>
                </a>
              ))}
          </div>

          {isEditor && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-3 border-t border-slate-100">
              <div className="space-y-2.5">
                <label className="block text-xs font-bold text-slate-700">
                  Handling Editor &amp; Screening Notes
                </label>
                <div className="flex flex-wrap gap-2">
                  <select
                    value={handlingEditorId}
                    onChange={(e) => setHandlingEditorId(e.target.value)}
                    className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
                  >
                    {editors.map((ed) => (
                      <option key={ed.id} value={ed.id}>
                        {ed.fullName} ({ed.role})
                      </option>
                    ))}
                  </select>
                  <select
                    value={noteVisibility}
                    onChange={(e) =>
                      setNoteVisibility(
                        e.target.value as "INTERNAL_ONLY" | "AUTHOR_VISIBLE"
                      )
                    }
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
                  >
                    <option value="INTERNAL_ONLY">Internal Note</option>
                    <option value="AUTHOR_VISIBLE">Author-Visible Note</option>
                  </select>
                </div>
                <textarea
                  rows={2}
                  value={screeningNote}
                  onChange={(e) => setScreeningNote(e.target.value)}
                  placeholder="Optional editorial screening remark..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => saveScreening("SCREENING")}
                    className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-navy text-xs font-semibold"
                  >
                    Save Screening Note
                  </button>
                  {["SUBMITTED", "SCREENING"].includes(submission.status) && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => saveScreening("UNDER_REVIEW")}
                      className="px-3 py-1.5 rounded-lg bg-navy hover:bg-navy-600 text-white text-xs font-semibold"
                    >
                      Move to Peer Review
                    </button>
                  )}
                </div>
              </div>

              <form
                onSubmit={uploadManualBlindedCopy}
                className="space-y-2.5 bg-slate-50 rounded-lg p-3.5 border border-slate-200"
              >
                <label className="block text-xs font-bold text-slate-700">
                  Upload Blinded Review Copy (for Double-Blind Reviewers)
                </label>
                <p className="text-[11px] text-slate-500">
                  Remove author names and affiliations before uploading so reviewers only see the anonymized manuscript.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="file"
                    accept=".pdf,.doc,.docx"
                    onChange={(e) =>
                      setBlindedFile(e.target.files?.[0] || null)
                    }
                    className="text-xs flex-1"
                  />
                  <button
                    type="submit"
                    disabled={busy || !blindedFile}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-navy text-white text-xs font-semibold disabled:opacity-50"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload Blinded Copy</span>
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      </section>

      {/* SECTION B: Author Information (Strictly hidden from Reviewers) */}
      {isEditor ? (
        <section className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-4">
          <div className="flex items-center gap-2">
            <Users className="w-5 h-5 text-navy" />
            <h2 className="text-lg font-serif font-bold text-navy">
              Author Information
            </h2>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-surface uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2.5">Order</th>
                  <th className="px-4 py-2.5">Full Name</th>
                  <th className="px-4 py-2.5">Designation &amp; Affiliation</th>
                  <th className="px-4 py-2.5">Email</th>
                  <th className="px-4 py-2.5">Phone</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {submission.authors.map((a) => (
                  <tr key={a.id}>
                    <td className="px-4 py-2.5 font-mono">
                      #{a.authorOrder}
                      {a.isCorresponding && (
                        <span className="ml-1.5 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-sans font-semibold text-[10px]">
                          Corresponding
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 font-semibold text-navy">
                      {a.fullName}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">
                      {a.designation}, {a.institution}
                    </td>
                    <td className="px-4 py-2.5 text-slate-700">{a.email}</td>
                    <td className="px-4 py-2.5 text-slate-600">{a.mobile}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p className="text-xs text-slate-500">
            Correspondence Address: {submission.addressLine1}
            {submission.addressLine2 ? `, ${submission.addressLine2}` : ""},{" "}
            {submission.city}, {submission.state}, {submission.country} —{" "}
            {submission.pincode}
          </p>
        </section>
      ) : (
        <section className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 flex items-center gap-2.5 text-xs text-emerald-900 font-medium">
          <Shield className="w-4 h-4 shrink-0" />
          <span>
            Double-blind peer review mode active: Author identities and contact details are concealed.
          </span>
        </section>
      )}

      {/* SECTION C: Peer Review Management (Integrated directly!) */}
      {isEditor && (
        <section className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-serif font-bold text-navy flex items-center gap-2">
                <UserCheck className="w-5 h-5 text-emeraldAction" />
                <span>Peer Review Management</span>
              </h2>
              <p className="text-xs text-slate-500">
                Assign reviewers, track invitations, and review submitted feedback directly from this page.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setAssignModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emeraldAction hover:bg-emeraldAction-700 text-white text-xs font-semibold transition-colors"
            >
              <UserPlus className="w-4 h-4" />
              <span>ASSIGN REVIEWER</span>
            </button>
          </div>

          {submission.reviews.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">
              No reviewers have been assigned to this manuscript yet. Click{" "}
              <strong>ASSIGN REVIEWER</strong> to send an invitation.
            </div>
          ) : (
            <div className="space-y-3">
              {submission.reviews.map((rev) => (
                <div
                  key={rev.id}
                  className="rounded-xl border border-slate-200 p-4 bg-slate-50/50 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-navy">
                        {rev.reviewer.fullName}{" "}
                        <span className="font-normal text-xs text-slate-500">
                          ({rev.reviewer.email})
                        </span>
                      </p>
                      <p className="text-xs text-slate-500">
                        Round {rev.roundNumber} · Due{" "}
                        {rev.dueDate.slice(0, 10)}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="px-2.5 py-0.5 rounded-full font-semibold bg-white border border-slate-200 text-slate-700">
                        Invitation: {rev.invitationStatus}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full font-semibold border ${
                          rev.status === "COMPLETED"
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : "bg-amber-50 text-amber-800 border-amber-200"
                        }`}
                      >
                        Review: {rev.status}
                      </span>
                      {rev.recommendation && (
                        <span className="px-2.5 py-0.5 rounded-full font-bold bg-navy text-gold">
                          {rev.recommendation.replace(/_/g, " ")}
                        </span>
                      )}
                    </div>
                  </div>

                  {rev.status === "COMPLETED" && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-slate-200 text-xs">
                      <div className="bg-white rounded-lg p-3 border border-slate-200">
                        <p className="font-bold text-navy mb-1">
                          Feedback for Author
                        </p>
                        <p className="text-slate-700 whitespace-pre-line">
                          {rev.commentsForAuthor ||
                            rev.comments ||
                            "No comments provided."}
                        </p>
                      </div>
                      <div className="bg-amber-50/70 rounded-lg p-3 border border-amber-200">
                        <p className="font-bold text-amber-900 mb-1">
                          Confidential Comments for Editor
                        </p>
                        <p className="text-amber-900 whitespace-pre-line">
                          {rev.confidentialCommentsForEditor ||
                            "No confidential comments."}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* ASSIGN REVIEWER MODAL */}
      {assignModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-lg font-serif font-bold text-navy">
                Assign Reviewer — {submission.paperId}
              </h3>
              <button
                type="button"
                onClick={() => setAssignModalOpen(false)}
                className="p-1 rounded-lg hover:bg-slate-100 text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {!addReviewerOpen ? (
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Search Existing Reviewer (Name, Email, Specialization)
                  </label>
                  <input
                    type="search"
                    value={expertiseFilter}
                    onChange={(e) => setExpertiseFilter(e.target.value)}
                    placeholder="Filter reviewers..."
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Select Reviewer
                  </label>
                  <select
                    value={selectedReviewerId}
                    onChange={(e) => setSelectedReviewerId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                  >
                    {filteredReviewers.length === 0 ? (
                      <option value="">No matching reviewers found</option>
                    ) : (
                      filteredReviewers.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.fullName} — {r.specialization || r.email}
                        </option>
                      ))
                    )}
                  </select>
                </div>

                {selectedReviewer && (
                  <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 text-xs space-y-1">
                    <p>
                      <strong>Name:</strong> {selectedReviewer.fullName}
                    </p>
                    <p>
                      <strong>Email:</strong> {selectedReviewer.email}
                    </p>
                    <p>
                      <strong>Specialization:</strong>{" "}
                      {selectedReviewer.specialization || "General"}
                    </p>
                    {selectedReviewer.expertiseKeywords.length > 0 && (
                      <p>
                        <strong>Expertise:</strong>{" "}
                        {selectedReviewer.expertiseKeywords.join(", ")}
                      </p>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Review Round
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={inviteRound}
                      onChange={(e) => setInviteRound(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Review Deadline
                    </label>
                    <input
                      type="date"
                      value={inviteDueDate}
                      onChange={(e) => setInviteDueDate(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                </div>

                {isDuplicateInRound && (
                  <div className="rounded-lg bg-amber-50 border border-amber-200 p-3 text-xs text-amber-800 flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>
                      This reviewer is already assigned to Round {inviteRound}. Choose a different reviewer or round.
                    </span>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={() => setAddReviewerOpen(true)}
                    className="text-xs font-semibold text-navy hover:text-gold-600 underline"
                  >
                    + Add New Reviewer
                  </button>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setAssignModalOpen(false)}
                      className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={
                        busy || !selectedReviewerId || isDuplicateInRound
                      }
                      onClick={assignReviewer}
                      className="px-4 py-2 rounded-lg bg-emeraldAction hover:bg-emeraldAction-700 text-white text-xs font-semibold disabled:opacity-50"
                    >
                      {busy ? "Sending Invitation..." : "Send Invitation"}
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <form onSubmit={addReviewer} className="space-y-3">
                <p className="text-xs text-slate-600">
                  Create a new reviewer account without leaving this manuscript.
                </p>
                <input
                  name="fullName"
                  required
                  placeholder="Full Name *"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  name="email"
                  type="email"
                  required
                  placeholder="Email Address *"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  name="password"
                  type="password"
                  required
                  minLength={8}
                  placeholder="Temporary Password (min 8 chars) *"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  name="specialization"
                  placeholder="Specialization (e.g., Computer Science)"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  name="expertiseKeywords"
                  placeholder="Expertise keywords (comma-separated)"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  name="institution"
                  placeholder="Institution / University"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <div className="flex justify-between pt-2">
                  <button
                    type="button"
                    onClick={() => setAddReviewerOpen(false)}
                    className="text-xs font-semibold text-slate-600 hover:underline"
                  >
                    ← Back to Reviewer List
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    className="px-4 py-2 rounded-lg bg-navy text-white text-xs font-semibold"
                  >
                    Create Reviewer
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* SECTION D: Editorial Decision Workflow */}
      {isEditor && (
        <section className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-5">
          <div className="flex items-center gap-2">
            <Gavel className="w-5 h-5 text-navy" />
            <h2 className="text-lg font-serif font-bold text-navy">
              Editorial Decision
            </h2>
          </div>

          <form onSubmit={issueDecision} className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {(
                [
                  { value: "ACCEPT", label: "Accept" },
                  { value: "MINOR_REVISION", label: "Minor Revision" },
                  { value: "MAJOR_REVISION", label: "Major Revision" },
                  { value: "REJECT", label: "Reject" },
                  { value: "MOVE_TO_REVIEW", label: "Move to Review" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setDecisionType(opt.value)}
                  className={`px-3 py-2.5 rounded-lg text-xs font-bold border transition-colors ${
                    decisionType === opt.value
                      ? opt.value === "ACCEPT"
                        ? "bg-emeraldAction text-white border-emeraldAction"
                        : opt.value === "REJECT"
                          ? "bg-red-600 text-white border-red-600"
                          : "bg-navy text-white border-navy"
                      : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {(decisionType === "MINOR_REVISION" ||
              decisionType === "MAJOR_REVISION") && (
              <div className="max-w-xs">
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Revision Deadline
                </label>
                <input
                  type="date"
                  value={revisionDueDate}
                  onChange={(e) => setRevisionDueDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Editorial Decision Letter / Remarks (sent to Author)
              </label>
              <textarea
                required
                minLength={10}
                rows={4}
                value={decisionLetter}
                onChange={(e) => setDecisionLetter(e.target.value)}
                placeholder="Write the official editorial decision letter and remarks..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="px-5 py-2.5 rounded-lg bg-navy hover:bg-navy-600 text-white text-xs font-bold disabled:opacity-50"
            >
              Confirm Final Decision ({decisionType.replace(/_/g, " ")})
            </button>
          </form>

          {submission.decisions.length > 0 && (
            <div className="pt-4 border-t border-slate-200 space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Decision History
              </h3>
              {submission.decisions.map((d) => (
                <div
                  key={d.id}
                  className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs space-y-1"
                >
                  <div className="flex justify-between font-bold text-navy">
                    <span>
                      Round {d.roundNumber}: {d.decision.replace(/_/g, " ")} (by{" "}
                      {d.decidedByName})
                    </span>
                    <span className="text-slate-500">
                      {d.decidedAt.slice(0, 10)}
                    </span>
                  </div>
                  <p className="text-slate-700 whitespace-pre-line">
                    {d.decisionLetter}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* SECTION E: Payment, Copyright Verification & Publication */}
      {isEditor && (
        <section className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-6">
          <h2 className="text-lg font-serif font-bold text-navy">
            Post-Acceptance: Payment, Copyright Verification &amp; Publication
          </h2>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Payment Card */}
            <div className="rounded-xl border border-slate-200 p-4 space-y-3">
              <h3 className="text-sm font-bold text-navy">
                1. APC Payment Verification
              </h3>
              {submission.payment ? (
                <div className="text-xs space-y-1 text-slate-700">
                  <p>
                    <strong>Amount:</strong> {submission.payment.currency}{" "}
                    {submission.payment.amount}
                  </p>
                  <p>
                    <strong>Status:</strong>{" "}
                    <span className="font-bold">
                      {submission.payment.paymentStatus}
                    </span>
                  </p>
                  <p>
                    <strong>Transaction Ref:</strong>{" "}
                    <span className="font-mono">
                      {submission.payment.transactionRef || "—"}
                    </span>
                  </p>
                </div>
              ) : (
                <p className="text-xs text-slate-500">
                  Payment record is created when the paper is accepted.
                </p>
              )}

              {submission.status === "ACCEPTED" && !isPaymentVerified && (
                <div className="pt-2 border-t border-slate-200 space-y-2">
                  <p className="text-[11px] font-bold text-slate-600">
                    Record Offline / Direct Payment
                  </p>
                  <input
                    type="text"
                    value={transactionRef}
                    onChange={(e) => setTransactionRef(e.target.value)}
                    placeholder="UTR / Bank Reference ID"
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                  />
                  <input
                    type="text"
                    value={offlineNotes}
                    onChange={(e) => setOfflineNotes(e.target.value)}
                    placeholder="Verification notes (optional)"
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                  />
                  <label className="flex items-center gap-2 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={offlineDoi}
                      onChange={(e) => setOfflineDoi(e.target.checked)}
                    />
                    Include DOI registration fee
                  </label>
                  <button
                    type="button"
                    disabled={busy || !transactionRef.trim()}
                    onClick={recordOfflinePayment}
                    className="px-3.5 py-1.5 rounded-lg bg-emeraldAction text-white text-xs font-semibold disabled:opacity-50"
                  >
                    Mark as Paid &amp; Issue Invoice
                  </button>
                </div>
              )}

              <div className="pt-2 border-t border-slate-200 space-y-2">
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={undertakingOk}
                    onChange={(e) => setUndertakingOk(e.target.checked)}
                  />
                  Undertaking Form Received / Confirmed
                </label>
                <button
                  type="button"
                  disabled={busy}
                  onClick={saveUndertakingFlag}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-navy"
                >
                  Save Undertaking Status
                </button>
              </div>
            </div>

            {/* Copyright Verification Card */}
            <div className="rounded-xl border border-slate-200 p-4 space-y-3">
              <h3 className="text-sm font-bold text-navy">
                2. Copyright Transfer Form Verification
              </h3>

              {currentCopyright ? (
                <div className="space-y-3 text-xs">
                  <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-navy">
                        {currentCopyright.originalFileName} (v
                        {currentCopyright.versionNumber})
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${
                          currentCopyright.verificationStatus === "VERIFIED"
                            ? "bg-emerald-100 text-emerald-800"
                            : currentCopyright.verificationStatus === "REJECTED"
                              ? "bg-red-100 text-red-800"
                              : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {currentCopyright.verificationStatus}
                      </span>
                    </div>
                    <p className="text-slate-500">
                      Uploaded:{" "}
                      {currentCopyright.uploadedAt
                        .slice(0, 19)
                        .replace("T", " ")}
                    </p>
                    {currentCopyright.verifiedAt && (
                      <p className="text-slate-500">
                        Reviewed:{" "}
                        {currentCopyright.verifiedAt
                          .slice(0, 19)
                          .replace("T", " ")}{" "}
                        {currentCopyright.verifiedByName
                          ? `by ${currentCopyright.verifiedByName}`
                          : ""}
                      </p>
                    )}
                    {currentCopyright.rejectionRemarks && (
                      <p className="text-red-700 font-medium">
                        Remarks: {currentCopyright.rejectionRemarks}
                      </p>
                    )}
                    <div className="pt-1.5">
                      <a
                        href={`/api/admin/submissions/${encodeURIComponent(submission.id)}/copyright?docId=${encodeURIComponent(currentCopyright.id)}`}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-navy text-white text-xs font-semibold"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download Signed Copyright PDF</span>
                      </a>
                    </div>
                  </div>

                  {currentCopyright.verificationStatus !== "VERIFIED" && (
                    <div className="space-y-2">
                      <textarea
                        rows={2}
                        value={copyrightRemarks}
                        onChange={(e) => setCopyrightRemarks(e.target.value)}
                        placeholder="Rejection remarks (required if rejecting)..."
                        className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                      />
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleCopyrightAction("VERIFY")}
                          className="px-3.5 py-1.5 rounded-lg bg-emeraldAction hover:bg-emeraldAction-700 text-white text-xs font-semibold"
                        >
                          Mark as Verified
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleCopyrightAction("REJECT")}
                          className="px-3.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold"
                        >
                          Mark as Rejected
                        </button>
                      </div>
                    </div>
                  )}

                  {submission.copyrightDocuments.length > 1 && (
                    <div className="pt-2 border-t border-slate-200">
                      <p className="font-bold text-slate-600 mb-1">
                        Upload History
                      </p>
                      <ul className="space-y-1 text-[11px] text-slate-500">
                        {submission.copyrightDocuments.map((doc) => (
                          <li
                            key={doc.id}
                            className="flex items-center justify-between"
                          >
                            <span>
                              v{doc.versionNumber}: {doc.originalFileName} (
                              {doc.verificationStatus})
                            </span>
                            <a
                              href={`/api/admin/submissions/${encodeURIComponent(submission.id)}/copyright?docId=${encodeURIComponent(doc.id)}`}
                              className="text-navy underline"
                            >
                              Download
                            </a>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-xs text-slate-500">
                  Author has not uploaded the signed Copyright Transfer Form yet.
                </p>
              )}
            </div>
          </div>

          {/* Galley Proof & Final Publication */}
          {submission.status === "ACCEPTED" && (
            <div className="pt-4 border-t border-slate-200 space-y-5">
              <form
                onSubmit={uploadGalleyProof}
                className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-bold text-navy">
                    Galley Proof (Optional Pre-Publication Author Check)
                  </p>
                  {submission.galleyProofUrl && (
                    <span className="text-xs font-semibold text-emerald-700">
                      {submission.authorProofApproved
                        ? "Author Approved Proof"
                        : "Proof Sent — Awaiting Author"}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="file"
                    accept=".pdf"
                    onChange={(e) => setProofFile(e.target.files?.[0] || null)}
                    className="text-xs flex-1"
                  />
                  <button
                    type="submit"
                    disabled={busy || !proofFile}
                    className="px-3.5 py-1.5 rounded-lg bg-navy text-white text-xs font-semibold disabled:opacity-50"
                  >
                    Upload Galley Proof
                  </button>
                </div>
              </form>

              <form
                onSubmit={handlePublish}
                className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-5 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-navy flex items-center gap-2">
                    <FileCode className="w-4 h-4 text-emeraldAction" />
                    <span>3. Publish to Journal Issue</span>
                  </h3>
                  {!canUnlockPublish && (
                    <span className="text-xs font-semibold text-amber-800">
                      Requires: Verified Payment + Verified Copyright + Undertaking Form
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <select
                    value={targetIssueId}
                    onChange={(e) => setTargetIssueId(e.target.value)}
                    className="sm:col-span-2 rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
                  >
                    {issues.map((iss) => (
                      <option key={iss.id} value={iss.id}>
                        {iss.label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    value={serialNumber}
                    onChange={(e) => setSerialNumber(e.target.value)}
                    placeholder="Serial #"
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
                  />
                </div>

                <textarea
                  required
                  rows={3}
                  value={finalAbstract}
                  onChange={(e) => setFinalAbstract(e.target.value)}
                  placeholder="Final published abstract *"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
                />

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    required
                    value={keywords}
                    onChange={(e) => setKeywords(e.target.value)}
                    placeholder="Keywords (comma-separated) *"
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
                  />
                  <input
                    value={pageRange}
                    onChange={(e) => setPageRange(e.target.value)}
                    placeholder="Page range (e.g. 1–10)"
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
                  />
                  <input
                    value={doi}
                    onChange={(e) => setDoi(e.target.value)}
                    placeholder="DOI (optional)"
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <input
                    type="file"
                    accept=".pdf"
                    onChange={(e) => setPdfFile(e.target.files?.[0] || null)}
                    className="text-xs"
                  />
                  <label className="flex items-center gap-2 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={adminOverride}
                      onChange={(e) => setAdminOverride(e.target.checked)}
                    />
                    Editorial override for galley proof approval
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={busy || !canUnlockPublish}
                  className="px-5 py-2.5 rounded-lg bg-emeraldAction hover:bg-emeraldAction-700 text-white text-xs font-bold disabled:opacity-50"
                >
                  Publish Article
                </button>
              </form>
            </div>
          )}

          {isPublished && publishedArticleId && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-sm font-bold text-emerald-900">
                <Award className="w-5 h-5 text-emerald-700" />
                <span>Article Published!</span>
              </div>
              <div className="flex flex-wrap gap-2">
                <a
                  href={`${PUBLIC_SITE_URL}/article/${encodeURIComponent(submission.paperId)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3.5 py-1.5 rounded-lg bg-navy text-white text-xs font-semibold"
                >
                  View Public Article
                </a>
                <a
                  href={`/api/articles/${encodeURIComponent(publishedArticleId)}/certificate?authorOrder=1`}
                  className="px-3.5 py-1.5 rounded-lg bg-gold text-white text-xs font-semibold"
                >
                  Download Author Certificate
                </a>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
