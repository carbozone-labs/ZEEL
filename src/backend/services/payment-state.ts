/** What a payment record means to authors and admins. Pure module. */
export type PaymentState =
  | "AWAITING" // nothing to review yet
  | "UNDER_REVIEW" // author submitted proof, admin has not decided
  | "VERIFIED"
  | "REJECTED"
  | "REFUNDED"
  | "ON_HOLD"; // historical AUTHORIZED / DISPUTED records

export function getPaymentState(
  payment: { paymentStatus: string; submittedAt: Date | string | null } | null | undefined
): PaymentState {
  if (!payment) return "AWAITING";
  switch (payment.paymentStatus) {
    case "VERIFIED":
      return "VERIFIED";
    case "FAILED":
      return "REJECTED";
    case "REFUNDED":
    case "PARTIALLY_REFUNDED":
      return "REFUNDED";
    case "AUTHORIZED":
    case "DISPUTED":
      return "ON_HOLD";
    case "PENDING":
      return payment.submittedAt ? "UNDER_REVIEW" : "AWAITING";
    default:
      return "AWAITING";
  }
}

export const PAYMENT_APPS = {
  GOOGLE_PAY: "Google Pay",
  PHONEPE: "PhonePe",
  PAYTM: "Paytm",
  OTHER: "Other bank / UPI app",
} as const;

export type PaymentApp = keyof typeof PAYMENT_APPS;

export const MAX_PROOF_BYTES = 5 * 1024 * 1024;

export const SUBMITTED_MESSAGE =
  "Your payment details have been submitted successfully. The Editorial Office will manually verify your transaction. Your payment will be marked as verified only after administrative approval.";

export const DECLARATION_TEXT =
  "I confirm that I have completed the payment using the official UPI details provided by the journal and that the transaction information and uploaded payment screenshot are genuine and accurate.";
