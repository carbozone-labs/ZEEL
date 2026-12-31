import Link from "next/link";
import type { EmailDeliveryStatus, Prisma } from "@prisma/client";
import { prisma } from "@backend/utils/prisma";
import { requirePagePermission } from "@backend/auth/rbac";
import { EmailResendButton } from "@frontend/components/admin/EmailResendButton";

export const dynamic = "force-dynamic";

const STATUSES: EmailDeliveryStatus[] = ["SENT", "FAILED", "QUEUED"];

export default async function AdminEmailsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; q?: string }>;
}) {
  await requirePagePermission("MANUSCRIPTS_MANAGE");
  const { status, q } = await searchParams;

  const where: Prisma.EmailLogWhereInput = {};
  if (status && STATUSES.includes(status as EmailDeliveryStatus)) {
    where.status = status as EmailDeliveryStatus;
  }
  if (q?.trim()) {
    const query = q.trim();
    where.OR = [
      { recipient: { contains: query, mode: "insensitive" } },
      { subject: { contains: query, mode: "insensitive" } },
      { paperId: { contains: query, mode: "insensitive" } },
      { templateKey: { contains: query, mode: "insensitive" } },
    ];
  }

  const [logs, sentCount, failedCount] = await Promise.all([
    prisma.emailLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    prisma.emailLog.count({ where: { status: "SENT" } }),
    prisma.emailLog.count({ where: { status: "FAILED" } }),
  ]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-serif font-bold text-navy">
            Email Activity &amp; Delivery Logs
          </h1>
          <p className="text-sm text-slate-600">
            Track acceptance notifications, reviewer invitations, and payment emails. Resend any failed delivery below.
          </p>
        </div>
        <div className="flex gap-3 text-xs font-semibold">
          <span className="px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200">
            Sent: {sentCount}
          </span>
          <span className="px-3 py-1.5 rounded-lg bg-red-50 text-red-700 border border-red-200">
            Failed: {failedCount}
          </span>
        </div>
      </div>

      <form
        method="GET"
        className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex flex-wrap gap-3"
      >
        <input
          type="search"
          name="q"
          defaultValue={q ?? ""}
          placeholder="Search recipient, subject, Paper ID, or type..."
          className="flex-1 min-w-[220px] rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
        <select
          name="status"
          defaultValue={status ?? ""}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
        >
          <option value="">All Statuses</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <button
          type="submit"
          className="px-4 py-2 rounded-lg bg-navy text-white text-xs font-semibold"
        >
          Filter
        </button>
      </form>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead className="bg-surface uppercase text-slate-500 border-b border-slate-200">
            <tr>
              <th className="px-4 py-3">Date &amp; Time</th>
              <th className="px-4 py-3">Recipient</th>
              <th className="px-4 py-3">Subject &amp; Type</th>
              <th className="px-4 py-3">Paper ID</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Error Details</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {logs.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                  No email logs recorded yet.
                </td>
              </tr>
            ) : (
              logs.map((log) => (
                <tr key={log.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-mono text-slate-500 whitespace-nowrap">
                    {(log.sentAt ?? log.createdAt)
                      .toISOString()
                      .replace("T", " ")
                      .slice(0, 19)}
                  </td>
                  <td className="px-4 py-3 font-medium text-navy">
                    {log.recipient}
                  </td>
                  <td className="px-4 py-3 max-w-xs">
                    <p className="font-semibold text-slate-900 truncate">
                      {log.subject}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {log.templateKey} · {log.provider}
                    </p>
                  </td>
                  <td className="px-4 py-3 font-mono whitespace-nowrap">
                    {log.paperId ? (
                      log.submissionId ? (
                        <Link
                          href={`/admin/submissions/${log.submissionId}`}
                          className="text-navy font-semibold underline"
                        >
                          {log.paperId}
                        </Link>
                      ) : (
                        log.paperId
                      )
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <span
                      className={`px-2.5 py-0.5 rounded-full font-bold border ${
                        log.status === "SENT"
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : log.status === "FAILED"
                            ? "bg-red-50 text-red-700 border-red-200"
                            : "bg-amber-50 text-amber-800 border-amber-200"
                      }`}
                    >
                      {log.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 max-w-xs text-red-700">
                    {log.errorMessage ? (
                      <span className="line-clamp-2">{log.errorMessage}</span>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    {(log.status === "FAILED" ||
                      log.templateKey === "paper_acceptance") && (
                      <EmailResendButton
                        emailLogId={log.id}
                        disabled={
                          !log.htmlBody &&
                          log.templateKey !== "paper_acceptance"
                        }
                      />
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
