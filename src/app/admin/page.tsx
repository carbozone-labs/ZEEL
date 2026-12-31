import Link from "next/link";
import type { Prisma, SubmissionStatus } from "@prisma/client";
import { prisma } from "@backend/utils/prisma";
import { requirePagePermission } from "@backend/auth/rbac";

export const dynamic = "force-dynamic";

const STATUS_OPTIONS: SubmissionStatus[] = [
  "SUBMITTED",
  "SCREENING",
  "UNDER_REVIEW",
  "REVISION_REQUIRED",
  "REVISION_SUBMITTED",
  "ACCEPTED",
  "REJECTED",
  "PUBLISHED",
];

function statusBadgeClass(status: string): string {
  switch (status) {
    case "ACCEPTED":
    case "PUBLISHED":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "REJECTED":
      return "bg-red-50 text-red-700 border-red-200";
    case "REVISION_REQUIRED":
      return "bg-amber-50 text-amber-800 border-amber-200";
    case "UNDER_REVIEW":
    case "REVISION_SUBMITTED":
      return "bg-blue-50 text-blue-700 border-blue-200";
    default:
      return "bg-slate-100 text-slate-700 border-slate-200";
  }
}

export default async function AdminOverviewPage({
  searchParams,
}: {
  searchParams: Promise<{
    status?: string;
    area?: string;
    payment?: string;
    copyright?: string;
    date?: string;
  }>;
}) {
  await requirePagePermission("DASHBOARD_VIEW");

  const { status, area, payment, copyright, date } = await searchParams;
  const where: Prisma.SubmissionWhereInput = {};

  if (status && STATUS_OPTIONS.includes(status as SubmissionStatus)) {
    where.status = status as SubmissionStatus;
  }
  if (area) {
    where.researchArea = area;
  }
  if (date) {
    const start = new Date(`${date}T00:00:00.000Z`);
    const end = new Date(`${date}T23:59:59.999Z`);
    if (!Number.isNaN(start.getTime())) {
      where.submittedAt = { gte: start, lte: end };
    }
  }
  if (payment === "VERIFIED") {
    where.payment = { is: { paymentStatus: "VERIFIED" } };
  } else if (payment === "PENDING") {
    where.payment = { is: { paymentStatus: { in: ["PENDING", "INITIATED", "AUTHORIZED"] } } };
  } else if (payment === "FAILED") {
    where.payment = { is: { paymentStatus: "FAILED" } };
  }

  if (copyright === "VERIFIED") {
    where.copyrightDocuments = { some: { isCurrent: true, verificationStatus: "VERIFIED" } };
  } else if (copyright === "PENDING") {
    where.copyrightDocuments = { some: { isCurrent: true, verificationStatus: "PENDING" } };
  } else if (copyright === "REJECTED") {
    where.copyrightDocuments = { some: { isCurrent: true, verificationStatus: "REJECTED" } };
  } else if (copyright === "NOT_SUBMITTED") {
    where.copyrightDocuments = { none: { isCurrent: true } };
  }

  const [
    totalCount,
    screeningCount,
    underReviewCount,
    acceptedCount,
    revisionCount,
    rejectedCount,
    pendingPaymentCount,
    pendingCopyrightCount,
    publishedCount,
    recentSubmissions,
    areas,
  ] = await Promise.all([
    prisma.submission.count(),
    prisma.submission.count({ where: { status: { in: ["SUBMITTED", "SCREENING"] } } }),
    prisma.submission.count({ where: { status: { in: ["UNDER_REVIEW", "REVISION_SUBMITTED"] } } }),
    prisma.submission.count({ where: { status: "ACCEPTED" } }),
    prisma.submission.count({ where: { status: "REVISION_REQUIRED" } }),
    prisma.submission.count({ where: { status: "REJECTED" } }),
    prisma.submission.count({
      where: {
        status: "ACCEPTED",
        OR: [
          { payment: null },
          { payment: { paymentStatus: { not: "VERIFIED" } } },
        ],
      },
    }),
    prisma.copyrightDocument.count({
      where: { isCurrent: true, verificationStatus: "PENDING" },
    }),
    prisma.submission.count({ where: { status: "PUBLISHED" } }),
    prisma.submission.findMany({
      where,
      orderBy: { submittedAt: "desc" },
      take: 25,
      include: {
        authors: { where: { isCorresponding: true }, take: 1 },
        payment: { select: { paymentStatus: true, currency: true, amount: true } },
        copyrightDocuments: {
          where: { isCurrent: true },
          take: 1,
          select: { verificationStatus: true },
        },
      },
    }),
    prisma.subjectArea.findMany({ orderBy: { displayOrder: "asc" } }),
  ]);

  const summaryCards = [
    { label: "Total Submissions", value: totalCount, href: "/admin/submissions", tone: "text-navy" },
    { label: "Pending Screening", value: screeningCount, href: "/admin/submissions?status=SUBMITTED", tone: "text-slate-800" },
    { label: "Under Review", value: underReviewCount, href: "/admin/submissions?status=UNDER_REVIEW", tone: "text-blue-700" },
    { label: "Accepted Papers", value: acceptedCount, href: "/admin/submissions?status=ACCEPTED", tone: "text-emerald-700" },
    { label: "Revision Required", value: revisionCount, href: "/admin/submissions?status=REVISION_REQUIRED", tone: "text-amber-700" },
    { label: "Rejected Papers", value: rejectedCount, href: "/admin/submissions?status=REJECTED", tone: "text-red-700" },
    { label: "Pending Payments", value: pendingPaymentCount, href: "/admin/submissions?status=ACCEPTED&payment=PENDING", tone: "text-amber-700" },
    { label: "Pending Copyright", value: pendingCopyrightCount, href: "/admin/submissions?copyright=PENDING", tone: "text-indigo-700" },
    { label: "Published Papers", value: publishedCount, href: "/admin/submissions?status=PUBLISHED", tone: "text-emerald-800" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-serif font-bold text-navy">Editorial Dashboard</h1>
          <p className="text-sm text-slate-600">
            Overview of manuscript pipeline, peer review, payments, copyright verification, and publication.
          </p>
        </div>
        <Link
          href="/admin/submissions"
          className="rounded-lg bg-navy hover:bg-navy-600 text-white text-xs font-semibold px-4 py-2.5 transition-colors"
        >
          View All Manuscripts
        </Link>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-9 gap-3">
        {summaryCards.map((card) => (
          <Link
            key={card.label}
            href={card.href}
            className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm hover:border-navy/40 transition-colors"
          >
            <p className={`text-2xl font-serif font-bold ${card.tone}`}>{card.value}</p>
            <p className="text-xs text-slate-600 mt-1 leading-snug">{card.label}</p>
          </Link>
        ))}
      </div>

      <section className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-serif font-bold text-navy">Recent Submissions</h2>
            <p className="text-xs text-slate-500">Filter manuscripts and click Manage Paper to handle screening, reviewers, decisions, payment, and copyright.</p>
          </div>
        </div>

        <form
          method="GET"
          className="p-4 bg-slate-50/70 border-b border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5"
        >
          <select
            name="status"
            defaultValue={status ?? ""}
            className="rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
          >
            <option value="">All Statuses</option>
            {STATUS_OPTIONS.map((st) => (
              <option key={st} value={st}>
                {st.replace(/_/g, " ")}
              </option>
            ))}
          </select>

          <select
            name="area"
            defaultValue={area ?? ""}
            className="rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
          >
            <option value="">All Research Areas</option>
            {areas.map((a) => (
              <option key={a.id} value={a.name}>
                {a.name}
              </option>
            ))}
          </select>

          <select
            name="payment"
            defaultValue={payment ?? ""}
            className="rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
          >
            <option value="">All Payment Statuses</option>
            <option value="PENDING">Payment Pending</option>
            <option value="VERIFIED">Payment Verified</option>
            <option value="FAILED">Payment Rejected/Failed</option>
          </select>

          <select
            name="copyright"
            defaultValue={copyright ?? ""}
            className="rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
          >
            <option value="">All Copyright Statuses</option>
            <option value="PENDING">Copyright Pending Review</option>
            <option value="VERIFIED">Copyright Verified</option>
            <option value="REJECTED">Copyright Rejected</option>
            <option value="NOT_SUBMITTED">Copyright Not Uploaded</option>
          </select>

          <input
            type="date"
            name="date"
            defaultValue={date ?? ""}
            className="rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
          />

          <div className="flex gap-2">
            <button
              type="submit"
              className="flex-1 rounded-lg bg-navy hover:bg-navy-600 text-white text-xs font-semibold px-3 py-2"
            >
              Filter
            </button>
            <Link
              href="/admin"
              className="rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold px-3 py-2 flex items-center"
            >
              Reset
            </Link>
          </div>
        </form>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-surface text-xs uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-5 py-3">Paper ID</th>
                <th className="px-5 py-3">Paper Title</th>
                <th className="px-5 py-3">Corresponding Author</th>
                <th className="px-5 py-3">Submitted Date</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {recentSubmissions.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-8 text-center text-slate-500">
                    No submissions match these filters.
                  </td>
                </tr>
              ) : (
                recentSubmissions.map((sub) => (
                  <tr key={sub.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5 font-mono font-semibold text-navy whitespace-nowrap">
                      {sub.paperId}
                    </td>
                    <td className="px-5 py-3.5 max-w-sm">
                      <p className="font-medium text-slate-900 truncate">{sub.title}</p>
                      <p className="text-xs text-slate-500">{sub.researchArea}</p>
                    </td>
                    <td className="px-5 py-3.5 text-slate-700 whitespace-nowrap">
                      {sub.authors[0]?.fullName ?? "—"}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-600 whitespace-nowrap">
                      {sub.submittedAt.toISOString().slice(0, 10)}
                    </td>
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <span
                        className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-semibold border ${statusBadgeClass(sub.status)}`}
                      >
                        {sub.status.replace(/_/g, " ")}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      <Link
                        href={`/admin/submissions/${sub.id}`}
                        className="inline-block px-3.5 py-1.5 rounded-lg bg-emeraldAction hover:bg-emeraldAction-700 text-white text-xs font-semibold transition-colors"
                      >
                        MANAGE PAPER
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
