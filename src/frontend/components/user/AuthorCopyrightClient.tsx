"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  Upload,
} from "lucide-react";

interface CopyrightDoc {
  id: string;
  versionNumber: number;
  isCurrent: boolean;
  originalFileName: string;
  fileSizeBytes: number;
  verificationStatus: "PENDING" | "VERIFIED" | "REJECTED";
  uploadedAt: string;
  verifiedAt: string | null;
  rejectionRemarks: string | null;
}

export function AuthorCopyrightClient({
  submissionId,
  paperId,
  paperTitle,
  documents,
}: {
  submissionId: string;
  paperId: string;
  paperTitle: string;
  documents: CopyrightDoc[];
}) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const currentDoc =
    documents.find((d) => d.isCurrent) ?? documents[0] ?? null;

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return;
    setBusy(true);
    setFeedback(null);

    const fd = new FormData();
    fd.append("file", file);

    const res = await fetch(
      `/api/user/submissions/${encodeURIComponent(submissionId)}/copyright`,
      {
        method: "POST",
        body: fd,
      }
    );
    const data = await res.json();
    setBusy(false);

    if (data.success) {
      setFile(null);
      setFeedback({ type: "success", text: data.message });
      router.refresh();
    } else {
      setFeedback({
        type: "error",
        text: data.message || "Failed to upload copyright form.",
      });
    }
  }

  const statusBadge = !currentDoc
    ? {
        label: "Not Submitted",
        cls: "bg-slate-100 text-slate-700 border-slate-200",
        icon: Clock,
      }
    : currentDoc.verificationStatus === "VERIFIED"
      ? {
          label: "Verified",
          cls: "bg-emerald-50 text-emerald-700 border-emerald-200",
          icon: CheckCircle2,
        }
      : currentDoc.verificationStatus === "REJECTED"
        ? {
            label: "Rejected — Action Required",
            cls: "bg-red-50 text-red-700 border-red-200",
            icon: AlertCircle,
          }
        : {
            label: "Uploaded — Pending Verification",
            cls: "bg-amber-50 text-amber-800 border-amber-200",
            icon: Clock,
          };

  const StatusIcon = statusBadge.icon;

  return (
    <div className="liquid-glass rounded-2xl p-6 space-y-4 border border-slate-200/80">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-navy/70">
            Step 2: Copyright Transfer
          </p>
          <h2 className="text-lg font-serif font-bold text-navy mt-0.5">
            Copyright Transfer Form
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            <span className="font-mono font-semibold">{paperId}</span> ·{" "}
            <span className="line-clamp-1">{paperTitle}</span>
          </p>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${statusBadge.cls}`}
        >
          <StatusIcon className="w-3.5 h-3.5" />
          <span>{statusBadge.label}</span>
        </span>
      </div>

      {feedback && (
        <div
          className={`p-3 rounded-xl text-xs font-medium border ${
            feedback.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-red-50 border-red-200 text-red-800"
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="flex flex-wrap gap-2.5">
        <a
          href={`/api/user/submissions/${encodeURIComponent(submissionId)}/copyright?download=template`}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-navy hover:bg-navy-600 text-white text-xs font-semibold transition-colors"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Download Copyright Form (PDF)</span>
        </a>
        {currentDoc && (
          <a
            href={`/api/user/submissions/${encodeURIComponent(submissionId)}/copyright?download=uploaded&docId=${encodeURIComponent(currentDoc.id)}`}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-slate-300 bg-white hover:bg-slate-50 text-navy text-xs font-semibold"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>View Uploaded PDF</span>
          </a>
        )}
      </div>

      {currentDoc && (
        <div className="rounded-xl bg-white/80 border border-slate-200 p-3.5 text-xs space-y-1">
          <p className="font-semibold text-navy">
            Uploaded File: {currentDoc.originalFileName} (v
            {currentDoc.versionNumber})
          </p>
          <p className="text-slate-500">
            Submitted on: {currentDoc.uploadedAt.slice(0, 10)} · Size:{" "}
            {Math.max(1, Math.round(currentDoc.fileSizeBytes / 1024))} KB
          </p>
          <p className="text-slate-600">
            Verification Status:{" "}
            <strong>{currentDoc.verificationStatus}</strong>
            {currentDoc.verifiedAt
              ? ` (${currentDoc.verifiedAt.slice(0, 10)})`
              : ""}
          </p>
          {currentDoc.verificationStatus === "REJECTED" &&
            currentDoc.rejectionRemarks && (
              <div className="mt-2 p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-800">
                <strong>Editorial Remarks:</strong>{" "}
                {currentDoc.rejectionRemarks}
              </div>
            )}
        </div>
      )}

      {currentDoc?.verificationStatus !== "VERIFIED" && (
        <form
          onSubmit={handleUpload}
          className="rounded-xl bg-slate-50/90 border border-slate-200 p-4 space-y-3"
        >
          <label className="block text-xs font-bold text-navy">
            {currentDoc?.verificationStatus === "REJECTED"
              ? "Upload Replacement Signed Copyright Form (PDF)"
              : currentDoc
                ? "Replace Uploaded Signed Copyright Form (PDF)"
                : "Upload Signed Copyright Form (PDF)"}
          </label>
          <p className="text-[11px] text-slate-500">
            Download the form above, sign it with all required author signatures, and upload the signed PDF (max 10 MB).
          </p>
          <div className="flex flex-wrap items-center gap-2.5">
            <input
              type="file"
              accept=".pdf,application/pdf"
              required
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="text-xs flex-1 min-w-[200px]"
            />
            <button
              type="submit"
              disabled={busy || !file}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-emeraldAction hover:bg-emeraldAction-700 text-white text-xs font-semibold disabled:opacity-50 transition-colors"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{busy ? "Uploading..." : "Upload Signed Copyright Form"}</span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
