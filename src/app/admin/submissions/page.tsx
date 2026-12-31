import Link from "next/link";
import { Prisma, SubmissionStatus } from "@prisma/client";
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

export default async function AdminSubmissionsPage({
  searchParams,
}: {
  searchParams: Promise<{
    status?: string;
    area?: string;
    q?: string;
    payment?: string;
    copyright?: string;
  }>;
}) {
  await requirePagePermission("MANUSCRIPTS_MANAGE");

  const { status, area, q, payment, copyright } = await searchParams;
  const where: Prisma.SubmissionWhereInput = {};

  if (status && STATUS_OPTIONS.includes(status as SubmissionStatus)) {
    where.status = status as SubmissionStatus;
  }

  if (area) {
    where.researchArea = area;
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
  }

  if (q && q.trim()) {
    const query = q.trim();
    where.OR = [
      { paperId: { contains: query, mode: "insensitive" } },
      { title: { contains: query, mode: "insensitive" } },
      {
        authors: {
          some: { fullName: { contains: query, mode: "insensitive" } },
        },
      },
    ];
  }

  const [submissions, areas] = await Promise.all([
    prisma.submission.findMany({
      where,
      orderBy: { submittedAt: "desc" },
      include: {
        authors: { where: { isCorresponding: true }, take: 1 },
      },
    }),
    prisma.subjectArea.findMany({ orderBy: { displayOrder: "asc" } }),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-serif font-bold text-navy">
          Manuscripts
        </h1>
        <p className="text-sm text-slate-600">
          Select <strong>Manage Paper</strong> on any submission to handle screening, peer review, editorial decisions, payment, copyright verification, and publication.
        </p>
      </div>

      <form
        method="GET"
        className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3"
      >
        <input
          type="search"
          name="q"
          defaultValue={q ?? ""}
          placeholder="Search Paper ID, Title, Author..."
          className="lg:col-span-2 rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />

        <select
          name="status"
          defaultValue={status ?? ""}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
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
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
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
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
        >
          <option value="">All Payment Statuses</option>
          <option value="PENDING">Payment Pending</option>
          <option value="VERIFIED">Payment Verified</option>
          <option value="FAILED">Payment Rejected</option>
        </select>

        <button
          type="submit"
          className="rounded-lg bg-navy hover:bg-navy-600 text-white text-sm font-semibold px-4 py-2 transition-colors"
        >
          Apply Filters
        </button>
      </form>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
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
            {submissions.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-5 py-8 text-center text-slate-500">
                  No submissions found matching these filters.
                </td>
              </tr>
            ) : (
              submissions.map((sub) => (
                <tr key={sub.id} className="hover:bg-slate-50/70">
                  <td className="px-5 py-3.5 font-mono font-semibold text-navy whitespace-nowrap">
                    {sub.paperId}
                  </td>
                  <td className="px-5 py-3.5 max-w-sm">
                    <p className="font-medium text-slate-900 truncate">{sub.title}</p>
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
    </div>
  );
}
