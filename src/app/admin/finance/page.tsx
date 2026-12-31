import { prisma } from "@backend/utils/prisma";
import { requirePagePermission } from "@backend/auth/rbac";
import { computeCurrencySeparatedTotals } from "@backend/services/finance";
import { FinanceManagerClient } from "@frontend/components/admin/FinanceManagerClient";

export const dynamic = "force-dynamic";

export default async function AdminFinancePage() {
  await requirePagePermission("FINANCE_MANAGE");

  const payments = await prisma.submissionPayment.findMany({
    orderBy: [{ submittedAt: { sort: "desc", nulls: "last" } }, { id: "asc" }],
    include: {
      verifiedBy: { select: { fullName: true } },
      attempts: {
        orderBy: { attemptNumber: "desc" },
        include: { reviewedBy: { select: { fullName: true } } },
      },
      submission: {
        select: {
          id: true,
          paperId: true,
          registrationId: true,
          title: true,
          authorUser: { select: { fullName: true, email: true } },
          authors: {
            where: { isCorresponding: true },
            take: 1,
            select: { fullName: true, email: true },
          },
        },
      },
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-serif font-bold text-navy">
          Payments, Invoices &amp; Verification
        </h1>
        <p className="text-sm text-slate-600">
          Manual UPI verification, PDF invoices and refund ledger. Always match
          the UTR against the journal&apos;s bank statement before approving: a
          screenshot alone can be edited.
        </p>
      </div>

      <FinanceManagerClient
        totals={computeCurrencySeparatedTotals(payments)}
        payments={payments.map((p) => {
          const author = p.submission.authors[0] ?? p.submission.authorUser;
          return {
            id: p.id,
            submissionId: p.submission.id,
            paperId: p.submission.paperId,
            registrationId: p.submission.registrationId,
            title: p.submission.title,
            authorName: author?.fullName ?? "",
            authorEmail: author?.email ?? "",
            currency: p.currency,
            amount: p.amount.toString(),
            includeDoi: p.includeDoi,
            method: p.paymentMethod || p.gateway,
            transactionRef: p.transactionRef || p.legacyGatewayPaymentId,
            paymentDate: p.paymentDate?.toISOString().slice(0, 10) ?? null,
            paymentTime: p.paymentTime,
            payerName: p.payerName,
            payerUpiId: p.payerUpiId,
            paymentApp: p.paymentApp,
            receiptNotes: p.receiptNotes,
            submittedAt: p.submittedAt?.toISOString() ?? null,
            hasScreenshot: Boolean(p.paymentScreenshotKey),
            paymentStatus: p.paymentStatus,
            invoiceNumber: p.invoiceNumber,
            verifiedAt: p.verifiedAt?.toISOString() ?? null,
            verifiedBy: p.verifiedBy?.fullName ?? null,
            reconciliationNotes: p.reconciliationNotes,
            refundAmount: p.refundAmount?.toString() ?? null,
            attempts: p.attempts.map((a) => ({
              id: a.id,
              attemptNumber: a.attemptNumber,
              transactionRef: a.transactionRef,
              amount: a.amount.toString(),
              submittedAt: a.submittedAt.toISOString(),
              outcome: a.outcome,
              reviewedBy: a.reviewedBy?.fullName ?? null,
              reviewNotes: a.reviewNotes,
              hasScreenshot: Boolean(a.screenshotKey),
            })),
          };
        })}
      />
    </div>
  );
}
