import type { Prisma } from "@prisma/client";

export type FinanceView = "PENDING" | "VERIFIED" | "REJECTED" | "ALL";

const day = (value: string | null, end: boolean) => {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  // Day boundaries follow the Editorial Office's timezone (IST).
  const d = new Date(`${value}T${end ? "23:59:59.999" : "00:00:00.000"}+05:30`);
  return Number.isNaN(d.getTime()) ? undefined : d;
};

export function financeWhere(search: URLSearchParams): Prisma.SubmissionPaymentWhereInput {
  const where: Prisma.SubmissionPaymentWhereInput = {};
  const view = search.get("view") as FinanceView | null;
  if (view === "PENDING") {
    where.paymentStatus = "PENDING";
    where.submittedAt = { not: null };
  } else if (view === "VERIFIED") where.paymentStatus = "VERIFIED";
  else if (view === "REJECTED") where.paymentStatus = "FAILED";

  const currency = search.get("currency");
  if (currency === "INR" || currency === "USD") where.currency = currency;

  const from = day(search.get("from"), false);
  const to = day(search.get("to"), true);
  if (from || to) {
    where.submittedAt = { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) };
  }

  const q = search.get("q")?.trim();
  if (q) {
    const has = { contains: q, mode: "insensitive" as const };
    where.OR = [
      { invoiceNumber: has },
      { transactionRef: has },
      { submission: { paperId: has } },
      { submission: { registrationId: has } },
      { submission: { authorUser: { is: { fullName: has } } } },
      { submission: { authorUser: { is: { email: has } } } },
      { submission: { authors: { some: { OR: [{ fullName: has }, { email: has }] } } } },
    ];
  }
  return where;
}

/** Quote every cell and neutralise spreadsheet formulas typed by authors. */
export function csvCell(value: unknown): string {
  let s = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}
