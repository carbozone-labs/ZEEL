/** Single source of truth for the APC fee. Pure module: safe on server and client. */
export type FeeCurrency = "INR" | "USD";

export const APC_FEES: Record<FeeCurrency, { base: number; doi: number }> = {
  INR: { base: 900, doi: 300 },
  USD: { base: 14, doi: 5 },
};

export function currencyForCountry(country: string): FeeCurrency {
  return country.trim().toLowerCase() === "india" ? "INR" : "USD";
}

export function calculateApc(currency: FeeCurrency, includeDoi: boolean): number {
  const fee = APC_FEES[currency];
  return fee.base + (includeDoi ? fee.doi : 0);
}
