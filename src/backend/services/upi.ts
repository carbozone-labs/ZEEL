import QRCode from "qrcode";
import { prisma } from "@backend/utils/prisma";

export const UPI_ID_PATTERN = /^[A-Za-z0-9._-]{2,256}@[A-Za-z][A-Za-z0-9.-]{1,64}$/;

export interface UpiConfig {
  upiId: string;
  payeeName: string;
}

/**
 * Admin settings (`upi_id`, `upi_payee_name`) win over UPI_ID / UPI_PAYEE_NAME.
 * Returns null when no valid UPI ID exists, so no QR is ever built from a guess.
 */
export async function getUpiConfig(): Promise<UpiConfig | null> {
  const rows = await prisma.journalSetting.findMany({
    where: { key: { in: ["upi_id", "upi_payee_name"] } },
  });
  const settings = new Map(rows.map((r) => [r.key, r.value.trim()]));
  const upiId = settings.get("upi_id") || process.env.UPI_ID?.trim() || "";
  const payeeName =
    settings.get("upi_payee_name") ||
    process.env.UPI_PAYEE_NAME?.trim() ||
    "Eagle Leap Publication";
  if (!UPI_ID_PATTERN.test(upiId)) return null;
  return { upiId, payeeName };
}

/** UPI is INR-only, so there is deliberately no currency parameter. */
export function buildUpiUri(params: UpiConfig & { amount: number; reference: string }): string {
  if (!UPI_ID_PATTERN.test(params.upiId)) throw new Error("Invalid UPI ID.");
  if (!params.payeeName.trim() || !params.reference.trim()) {
    throw new Error("UPI payee name and reference are required.");
  }
  if (!Number.isFinite(params.amount) || params.amount <= 0) {
    throw new Error("UPI amount must be positive.");
  }
  // encodeURIComponent (not URLSearchParams) so spaces become %20, not "+".
  const enc = (v: string) => encodeURIComponent(v);
  return (
    `upi://pay?pa=${enc(params.upiId).replace(/%40/g, "@")}` +
    `&pn=${enc(params.payeeName.trim())}` +
    `&am=${params.amount.toFixed(2)}&cu=INR` +
    `&tn=${enc(params.reference.trim())}`
  );
}

export function buildUpiQr(uri: string): Promise<string> {
  return QRCode.toDataURL(uri, { width: 640, margin: 4, errorCorrectionLevel: "M" });
}
