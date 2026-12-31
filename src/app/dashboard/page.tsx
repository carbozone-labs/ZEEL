import { getPaymentState } from "@backend/services/payment-state";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Award, CreditCard, Download, FilePlus2, FileText } from "lucide-react";
import { prisma } from "@backend/utils/prisma";
import { getUserSession } from "@backend/auth/user-auth";
import { UserLogoutButton } from "@frontend/components/user/UserLogoutButton";
import { NotificationBell } from "@frontend/components/notifications/NotificationBell";

export const dynamic = "force-dynamic";

export default async function AuthorDashboardPage() {
  const session = await getUserSession();
  if (!session) redirect("/login");

  const author = await prisma.authorUser.findUnique({
    where: { id: session.sub },
    include: {
      submissions: {
        orderBy: { submittedAt: "desc" },
        include: {
          payment: true,
          copyrightDocuments: {
            where: { isCurrent: true },
            take: 1,
          },
        },
      },
    },
  });

  if (!author) redirect("/login");

  const paperIds = author.submissions.map((s) => s.paperId);
  const publishedArticles = paperIds.length
    ? await prisma.article.findMany({
        where: { paperId: { in: paperIds } },
        select: { id: true, paperId: true },
      })
    : [];

  const articleByPaperId = new Map(
    publishedArticles.map((a) => [a.paperId, a.id])
  );

  const stats = {
    total: author.submissions.length,
    underReview: author.submissions.filter((s) =>
      ["SUBMITTED", "SCREENING", "UNDER_REVIEW", "REVISION_SUBMITTED"].includes(s.status)
    ).length,
    revisionRequired: author.submissions.filter((s) => s.status === "REVISION_REQUIRED").length,
    accepted: author.submissions.filter((s) => s.status === "ACCEPTED").length,
    rejected: author.submissions.filter((s) => s.status === "REJECTED").length,
    published: author.submissions.filter((s) => s.status === "PUBLISHED").length,
    pendingPayments: author.submissions.filter(
      (s) =>
        s.status === "ACCEPTED" &&
        s.payment &&
        s.payment.paymentStatus !== "VERIFIED"
    ).length,
    verifiedPayments: author.submissions.filter(
      (s) => s.payment?.paymentStatus === "VERIFIED"
    ).length,
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="liquid-glass relative z-30 rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <span className="liquid-pill inline-block px-3 py-0.5 rounded-full bg-navy-50 text-navy text-xs font-semibold border border-navy-100 mb-2">
            Author / Researcher Portal
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-bold text-navy">
            Welcome, {author.fullName}
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
            {author.email}
            {author.designation ? ` • ${author.designation}` : ""}
            {author.institution ? `, ${author.institution}` : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <NotificationBell portal="author" variant="light" />
          <Link
            href="/submit-paper"
            className="liquid-btn inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-emeraldAction hover:bg-emeraldAction-700 text-white text-xs sm:text-sm font-semibold"
          >
            <FilePlus2 className="w-4 h-4" aria-hidden="true" />
            <span>Submit New Paper</span>
          </Link>
          <UserLogoutButton />
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
        {[
          { label: "Total", value: stats.total, cls: "text-navy bg-white/80 border-slate-200" },
          { label: "Under Review", value: stats.underReview, cls: "text-sky-800 bg-sky-50/80 border-sky-200" },
          { label: "Revision Req.", value: stats.revisionRequired, cls: "text-amber-800 bg-amber-50/80 border-amber-200" },
          { label: "Accepted", value: stats.accepted, cls: "text-emerald-800 bg-emerald-50/80 border-emerald-200" },
          { label: "Rejected", value: stats.rejected, cls: "text-red-800 bg-red-50/80 border-red-200" },
          { label: "Published", value: stats.published, cls: "text-indigo-800 bg-indigo-50/80 border-indigo-200" },
          { label: "Pending Pay", value: stats.pendingPayments, cls: "text-orange-800 bg-orange-50/80 border-orange-200" },
          { label: "Verified Pay", value: stats.verifiedPayments, cls: "text-emerald-800 bg-emerald-50/80 border-emerald-200" },
        ].map((item) => (
          <div key={item.label} className={`rounded-xl border p-3 text-center ${item.cls}`}>
            <div className="text-xl font-bold font-mono">{item.value}</div>
            <div className="text-[11px] font-semibold uppercase tracking-wide opacity-80">{item.label}</div>
          </div>
        ))}
      </div>

      <div className="liquid-glass rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200/70 flex items-center justify-between">
          <h2 className="text-lg font-serif font-bold text-navy flex items-center gap-2">
            <FileText className="w-5 h-5 text-gold" aria-hidden="true" />
            <span>My Submitted Manuscripts ({author.submissions.length})</span>
          </h2>
        </div>

        {author.submissions.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-sm text-slate-600">
              You have not submitted any manuscripts from this account yet.
            </p>
            <Link
              href="/submit-paper"
              className="liquid-btn inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-navy text-white text-xs font-semibold"
            >
              <span>Submit Your First Paper</span>
            </Link>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-white/60 text-xs uppercase text-slate-500 border-b border-slate-200/70">
                <tr>
                  <th className="px-5 py-3">Paper / Reg ID</th>
                  <th className="px-5 py-3">Manuscript Title</th>
                  <th className="px-5 py-3">Submitted</th>
                  <th className="px-5 py-3">Editorial Status</th>
                  <th className="px-5 py-3">Copyright</th>
                  <th className="px-5 py-3">APC Payment</th>
                  <th className="px-5 py-3 text-right">Actions &amp; Downloads</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70">
                {author.submissions.map((sub) => {
                  const publishedArticleId = articleByPaperId.get(sub.paperId);
                  return (
                    <tr key={sub.id} className="hover:bg-white/40">
                      <td className="px-5 py-4 font-mono text-xs">
                        <div className="font-bold text-navy">{sub.paperId}</div>
                        <div className="text-slate-500">
                          {sub.registrationId}
                        </div>
                      </td>
                      <td className="px-5 py-4 max-w-xs">
                        <p className="font-semibold text-navy line-clamp-2">
                          {sub.title}
                        </p>
                        <p className="text-xs text-slate-500">
                          {sub.researchArea} ({sub.language})
                        </p>
                      </td>
                      <td className="px-5 py-4 text-xs text-slate-600">
                        {sub.submittedAt.toISOString().slice(0, 10)}
                      </td>
                      <td className="px-5 py-4">
                        <span className="liquid-pill inline-block px-2.5 py-0.5 rounded-full text-xs font-bold bg-navy-50 text-navy border border-navy-100">
                          {sub.status}
                        </span>
                      </td>
                      <td className="px-5 py-4 text-xs">
                        {["ACCEPTED", "PUBLISHED"].includes(sub.status) ? (
                          (() => {
                            const doc = sub.copyrightDocuments[0];
                            if (doc?.verificationStatus === "VERIFIED" || sub.payment?.copyrightFormReceived) {
                              return <span className="liquid-pill inline-block px-2.5 py-0.5 rounded-full font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">Approved</span>;
                            }
                            if (doc?.verificationStatus === "REJECTED") {
                              return <span className="liquid-pill inline-block px-2.5 py-0.5 rounded-full font-semibold bg-red-50 text-red-700 border border-red-200">Correction Req.</span>;
                            }
                            if (doc) {
                              return <span className="liquid-pill inline-block px-2.5 py-0.5 rounded-full font-semibold bg-amber-50 text-amber-800 border border-amber-200">Under Review</span>;
                            }
                            return <span className="liquid-pill inline-block px-2.5 py-0.5 rounded-full font-semibold bg-slate-100 text-slate-700 border border-slate-200">Not Submitted</span>;
                          })()
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-5 py-4 text-xs space-y-1">
                        {sub.payment ? (
                          <>
                            <span
                              className={`liquid-pill inline-block px-2.5 py-0.5 rounded-full font-semibold ${
                                sub.payment.paymentStatus === "VERIFIED"
                                  ? "bg-emeraldAction-50 text-emeraldAction-700 border border-emeraldAction-100"
                                  : sub.payment.paymentStatus === "FAILED"
                                  ? "bg-red-50 text-red-700 border border-red-200"
                                  : "bg-gold-50 text-gold-700 border border-gold-100"
                              }`}
                            >
                              {getPaymentState(sub.payment) === "AWAITING" ? "NOT PAID" : sub.payment.paymentStatus} ({sub.payment.currency}{" "}
                              {sub.payment.amount.toString()})
                            </span>
                            {getPaymentState(sub.payment) === "UNDER_REVIEW" && (
                              <p className="text-gold-700 max-w-[16rem]">
                                Payment verification is in progress. The Editorial Office is reviewing your payment.
                              </p>
                            )}
                            {getPaymentState(sub.payment) === "REJECTED" && (
                              <div className="text-red-700 max-w-[16rem]">
                                <p>Your payment could not be verified. Please review the administrator&apos;s remarks and resubmit valid payment details.</p>
                                <p><strong>Remarks:</strong> {sub.payment.reconciliationNotes}</p>
                              </div>
                            )}
                            {sub.payment.paymentStatus === "VERIFIED" && (
                              <div className="text-slate-600">
                                <p className="text-emeraldAction-700">Your payment has been successfully verified.</p>
                                <p>Ref: <span className="font-mono">{sub.payment.transactionRef}</span></p>
                                {sub.payment.verifiedAt && (
                                  <p>Verified: {sub.payment.verifiedAt.toLocaleDateString("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" })}</p>
                                )}
                              </div>
                            )}
                            {sub.payment.invoiceNumber && (
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-[11px] text-slate-600">
                                  {sub.payment.invoiceNumber}
                                </span>
                                <a
                                  href={`/api/payments/${encodeURIComponent(sub.payment.id)}/invoice`}
                                  className="text-[11px] font-semibold text-emeraldAction hover:underline"
                                >
                                  Invoice PDF
                                </a>
                              </div>
                            )}
                          </>
                        ) : (
                          <span className="text-slate-400">Awaiting Decision</span>
                        )}
                      </td>
                      <td className="px-5 py-4 text-right">
                        {sub.status === "PUBLISHED" && publishedArticleId ? (
                          <div className="inline-flex flex-wrap justify-end gap-2">
                            <a
                              href={`/api/articles/${encodeURIComponent(
                                publishedArticleId
                              )}/certificate?authorOrder=1`}
                              className="liquid-btn inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-gold text-white text-xs font-semibold"
                            >
                              <Award className="w-3.5 h-3.5" />
                              <span>Certificate</span>
                            </a>
                            <a
                              href={`/api/articles/${encodeURIComponent(
                                publishedArticleId
                              )}/download`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="liquid-btn inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-emeraldAction text-white text-xs font-semibold"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>PDF</span>
                            </a>
                          </div>
                        ) : sub.status === "ACCEPTED" ? (
                          <div className="inline-flex flex-wrap justify-end items-center gap-2">
                            {sub.payment?.paymentStatus !== "VERIFIED" && (
                              <Link
                                href={`/dashboard/pay/${sub.id}`}
                                className="liquid-btn inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-emeraldAction hover:bg-emeraldAction-700 text-white text-xs font-semibold"
                              >
                                <CreditCard className="w-3.5 h-3.5" />
                                <span>
                                  {getPaymentState(sub.payment) === "REJECTED"
                                    ? "Resubmit Payment"
                                    : getPaymentState(sub.payment) === "AWAITING"
                                      ? "Pay APC Fee"
                                      : "Payment Status"}
                                </span>
                              </Link>
                            )}
                            <Link
                              href={`/dashboard/submissions/${sub.id}`}
                              className="text-xs font-semibold text-navy hover:text-gold-600 underline"
                            >
                              Copyright &amp; Timeline
                            </Link>
                          </div>
                        ) : sub.status === "REVISION_REQUIRED" ? (
                          <Link
                            href={`/dashboard/submissions/${sub.id}`}
                            className="liquid-btn inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-gold hover:bg-gold-600 text-white text-xs font-semibold"
                          >
                            <span>Submit Revision</span>
                          </Link>
                        ) : (
                          <Link
                            href={`/dashboard/submissions/${sub.id}`}
                            className="text-xs font-semibold text-navy hover:text-gold-600 underline"
                          >
                            View Timeline
                          </Link>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
