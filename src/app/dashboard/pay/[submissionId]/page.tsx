import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AlertCircle, ArrowLeft, CheckCircle2, Clock } from "lucide-react";
import { prisma } from "@backend/utils/prisma";
import { getUserSession } from "@backend/auth/user-auth";
import { getJournalConfig } from "@backend/data/journal-data";
import { APC_FEES, calculateApc, currencyForCountry } from "@backend/services/fees";
import { getPaymentState } from "@backend/services/payment-state";
import { buildUpiQr, buildUpiUri, getUpiConfig } from "@backend/services/upi";
import { AuthorPaymentClient } from "@frontend/components/user/AuthorPaymentClient";

export const dynamic = "force-dynamic";

const formatDate = (d: Date) =>
  d.toLocaleDateString("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" });

export default async function AuthorPaymentPage({
  params,
}: {
  params: Promise<{ submissionId: string }>;
}) {
  const session = await getUserSession();
  if (!session) redirect("/login");

  const { submissionId } = await params;
  const [config, submission] = await Promise.all([
    getJournalConfig(),
    prisma.submission.findFirst({
      where: { id: submissionId, authorUserId: session.sub },
      include: { payment: true },
    }),
  ]);
  if (!submission) notFound();

  const payment = submission.payment;
  const state = getPaymentState(payment);
  const eligible = submission.status === "ACCEPTED" && (state === "AWAITING" || state === "REJECTED");

  let formProps: React.ComponentProps<typeof AuthorPaymentClient> | null = null;
  if (eligible) {
    const currency = currencyForCountry(submission.country);
    // UPI details are loaded only for an eligible INR author.
    const upiConfig = currency === "INR" ? await getUpiConfig() : null;
    const quote = async (includeDoi: boolean) => {
      const amount = calculateApc(currency, includeDoi);
      const upiUri = buildUpiUri({ ...upiConfig!, amount, reference: submission.paperId });
      return { amount, upiUri, qrDataUrl: await buildUpiQr(upiUri) };
    };
    formProps = {
      submissionId: submission.id,
      journalName: config.journalTitle,
      paperId: submission.paperId,
      registrationId: submission.registrationId,
      title: submission.title,
      authorName: session.fullName,
      authorEmail: session.email,
      editorEmail: config.contactEmail,
      currency,
      baseAmount: APC_FEES[currency].base,
      doiAmount: APC_FEES[currency].doi,
      upi: upiConfig ? { ...upiConfig, base: await quote(false), withDoi: await quote(true) } : null,
      defaults: {
        includeDoi: payment?.includeDoi ?? false,
        payerName: payment?.payerName ?? session.fullName,
      },
    };
  }

  const amountLabel = payment ? `${payment.currency} ${payment.amount.toString()}` : "";

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6">
      <Link href="/dashboard" className="liquid-pill inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-white/80 text-sm font-semibold text-navy hover:text-gold-600">
        <ArrowLeft className="w-4 h-4" />
        <span>Back to My Dashboard</span>
      </Link>

      <div>
        <h1 className="text-2xl sm:text-3xl font-serif font-bold text-navy">
          Paper Processing Charge (APC) Payment
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Manuscript <strong>{submission.paperId}</strong>
        </p>
      </div>

      {state === "REJECTED" && (
        <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-800 flex gap-3">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <div className="space-y-1">
            <p className="font-semibold">
              Your payment could not be verified. Please review the administrator&apos;s remarks and resubmit valid payment details.
            </p>
            <p><strong>Remarks:</strong> {payment?.reconciliationNotes || "No remarks recorded."}</p>
            <p>Submitted reference: <span className="font-mono">{payment?.transactionRef}</span>. If the money was already debited, do not pay again.</p>
          </div>
        </div>
      )}

      {state === "VERIFIED" && payment ? (
        <div className="liquid-glass rounded-2xl border border-emeraldAction-100 p-8 text-center space-y-3">
          <CheckCircle2 className="w-10 h-10 text-emeraldAction mx-auto" />
          <h2 className="text-xl font-serif font-bold text-navy">Your payment has been successfully verified.</h2>
          <dl className="text-sm text-slate-700 space-y-1">
            <div>Invoice number: <strong className="font-mono">{payment.invoiceNumber ?? "Being generated"}</strong></div>
            <div>Amount: <strong>{amountLabel}</strong></div>
            <div>Transaction reference: <strong className="font-mono">{payment.transactionRef ?? "—"}</strong></div>
            <div>Verified on: <strong>{payment.verifiedAt ? formatDate(payment.verifiedAt) : "—"}</strong></div>
          </dl>
          {payment.invoiceNumber && (
            <a href={`/api/payments/${encodeURIComponent(payment.id)}/invoice`} className="inline-flex items-center px-5 py-2.5 rounded-full bg-navy text-white text-sm font-semibold">
              Download invoice (PDF)
            </a>
          )}
        </div>
      ) : state === "UNDER_REVIEW" && payment ? (
        <div className="liquid-glass rounded-2xl p-8 text-center space-y-3">
          <Clock className="w-10 h-10 text-gold-700 mx-auto" />
          <h2 className="text-lg font-serif font-bold text-navy">
            Payment verification is in progress. The Editorial Office is reviewing your payment.
          </h2>
          <p className="text-sm text-slate-600">
            {amountLabel} · Reference <span className="font-mono">{payment.transactionRef}</span> · Submitted {formatDate(payment.submittedAt!)}
          </p>
        </div>
      ) : formProps ? (
        <AuthorPaymentClient {...formProps} />
      ) : (
        <div className="liquid-glass rounded-2xl p-8 text-center text-sm text-slate-600">
          {state === "REFUNDED"
            ? `This payment has a recorded refund. Please contact ${config.contactEmail}.`
            : state === "ON_HOLD"
              ? `This payment is on hold. Please contact ${config.contactEmail} before paying again.`
              : `APC payment is unlocked once your manuscript status becomes ACCEPTED. Current status: ${submission.status}.`}
        </div>
      )}
    </div>
  );
}
