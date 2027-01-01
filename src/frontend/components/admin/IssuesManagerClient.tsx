"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Star } from "lucide-react";

interface VolumeItem {
  id: string;
  volumeNumber: number;
  publicationYear: number;
  title: string;
  issues: {
    id: string;
    issueNumber: number;
    issueType: string;
    periodLabel: string;
    isCurrentIssue: boolean;
    articleCount: number;
  }[];
}

export function IssuesManagerClient({ volumes }: { volumes: VolumeItem[] }) {
  const router = useRouter();
  const [volNum, setVolNum] = useState("");
  const [pubYear, setPubYear] = useState(String(new Date().getFullYear()));
  const [volTitle, setVolTitle] = useState("");

  const [selectedVolId, setSelectedVolId] = useState(volumes[0]?.id ?? "");
  const [issueNum, setIssueNum] = useState("");
  const [issueType, setIssueType] = useState("REGULAR");
  const [periodLabel, setPeriodLabel] = useState("");
  const [coverUrl, setCoverUrl] = useState("");
  const [deadline, setDeadline] = useState("");
  const [isCurrent, setIsCurrent] = useState(false);

  async function createVolume(e: React.FormEvent) {
    e.preventDefault();
    await fetch("/api/admin/issues", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "CREATE_VOLUME",
        volumeNumber: Number(volNum),
        publicationYear: Number(pubYear),
        title: volTitle,
      }),
    });
    setVolNum("");
    setVolTitle("");
    router.refresh();
  }

  async function createIssue(e: React.FormEvent) {
    e.preventDefault();
    await fetch("/api/admin/issues", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "CREATE_ISSUE",
        volumeId: selectedVolId,
        issueNumber: Number(issueNum),
        issueType,
        periodLabel,
        coverImageUrl: coverUrl,
        submissionDeadline: deadline,
        isCurrentIssue: isCurrent,
      }),
    });
    setIssueNum("");
    setPeriodLabel("");
    setCoverUrl("");
    router.refresh();
  }

  async function setCurrentIssue(issueId: string) {
    await fetch("/api/admin/issues", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "SET_CURRENT", issueId }),
    });
    router.refresh();
  }

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form
          onSubmit={createVolume}
          className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3"
        >
          <h2 className="text-base font-serif font-bold text-navy">
            Create New Volume
          </h2>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Volume Number <span className="text-red-600">*</span>
              </label>
              <input
                type="number"
                required
                placeholder="e.g., 1"
                value={volNum}
                onChange={(e) => setVolNum(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Publication Year <span className="text-red-600">*</span>
              </label>
              <input
                type="number"
                required
                placeholder="e.g., 2027"
                value={pubYear}
                onChange={(e) => setPubYear(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Volume Title <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              required
              placeholder="e.g., Volume 1 (2027)"
              value={volTitle}
              onChange={(e) => setVolTitle(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-navy text-white text-xs font-semibold"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Volume</span>
          </button>
        </form>

        <form
          onSubmit={createIssue}
          className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3"
        >
          <h2 className="text-base font-serif font-bold text-navy">
            Create New Issue
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Select Volume <span className="text-red-600">*</span>
              </label>
              <select
                value={selectedVolId}
                onChange={(e) => setSelectedVolId(e.target.value)}
                required
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                {volumes.length === 0 ? (
                  <option value="">Create a Volume first</option>
                ) : (
                  volumes.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.title}
                    </option>
                  ))
                )}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Issue Number (1–6) <span className="text-red-600">*</span>
              </label>
              <input
                type="number"
                required
                placeholder="e.g., 1"
                value={issueNum}
                onChange={(e) => setIssueNum(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Issue Type <span className="text-red-600">*</span>
              </label>
              <select
                value={issueType}
                onChange={(e) => setIssueType(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                <option value="REGULAR">Regular Bi-Monthly Issue</option>
                <option value="SPECIAL_CONFERENCE">Special / Conference Issue</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Submission Deadline <span className="text-slate-400 font-normal">(Optional)</span>
              </label>
              <input
                type="date"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Period Label <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              required
              placeholder="e.g., January–February 2027"
              value={periodLabel}
              onChange={(e) => setPeriodLabel(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Cover Image URL <span className="text-slate-400 font-normal">(Optional)</span>
            </label>
            <input
              type="text"
              placeholder="https://..."
              value={coverUrl}
              onChange={(e) => setCoverUrl(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={isCurrent}
              onChange={(e) => setIsCurrent(e.target.checked)}
            />
            <span>Set as Active Current Issue</span>
          </label>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emeraldAction text-white text-xs font-semibold"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Issue</span>
          </button>
        </form>
      </div>

      <div className="space-y-4">
        {volumes.map((vol) => (
          <div
            key={vol.id}
            className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3"
          >
            <h3 className="text-lg font-serif font-bold text-navy">
              {vol.title}
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {vol.issues.map((iss) => (
                <div
                  key={iss.id}
                  className="p-4 rounded-lg border border-slate-200 bg-surface flex flex-col justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-navy text-sm">
                        Issue {iss.issueNumber}
                      </span>
                      {iss.isCurrentIssue && (
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emeraldAction text-white">
                          CURRENT
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-600 mt-1">
                      {iss.periodLabel}
                    </p>
                    <p className="text-xs font-semibold text-navy mt-1">
                      {iss.articleCount} Published Articles
                    </p>
                  </div>
                  {!iss.isCurrentIssue && (
                    <button
                      type="button"
                      onClick={() => setCurrentIssue(iss.id)}
                      className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded bg-navy text-white text-xs font-semibold hover:bg-navy-600"
                    >
                      <Star className="w-3.5 h-3.5 text-gold" />
                      <span>Mark as Current Issue</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
