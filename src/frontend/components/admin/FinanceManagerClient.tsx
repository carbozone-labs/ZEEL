"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Download, FileSpreadsheet, X, ZoomIn, ZoomOut } from "lucide-react";
import { getPaymentState, PAYMENT_APPS, type PaymentApp } from "@backend/services/payment-state";

interface Attempt {
  id: string;
  attemptNumber: number;
  transactionRef: string | null;
  amount: string;
  submittedAt: string;
  outcome: string;
  reviewedBy: string | null;
  reviewNotes: string | null;
  hasScreenshot: boolean;
}

interface PaymentItem {
  id: string;
  submissionId: string;
  paperId: string;
  registrationId: string;
  title: string;
  authorName: string;
  authorEmail: string;
  currency: "INR" | "USD";
  amount: string;
  includeDoi: boolean;
  method: string;
  transactionRef: string | null;
  paymentDate: string | null;
  paymentTime: string | null;
  payerName: string | null;
  payerUpiId: string | null;
  paymentApp: string | null;
  receiptNotes: string | null;
  submittedAt: string | null;
  hasScreenshot: boolean;
  paymentStatus: string;
  invoiceNumber: string | null;
  verifiedAt: string | null;
  verifiedBy: string | null;
  reconciliationNotes: string | null;
  refundAmount: string | null;
  attempts: Attempt[];
}

interface Totals {
  inrVerified: number;
  usdVerified: number;
  inrRefunded: number;
  usdRefunded: number;
  pendingCount: number;
  failedOrDisputedCount: number;
}

const VIEWS = [
  ["PENDING", "Pending UPI Verification"],
  ["VERIFIED", "Verified"],
  ["REJECTED", "Rejected"],
  ["ALL", "All Payments"],
] as const;
type View = (typeof VIEWS)[number][0];

const input = "rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white";
const button = "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold disabled:opacity-50";

const istDateTime = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }) : "—";
const istDay = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

function statusLabel(p: PaymentItem) {
  const state = getPaymentState(p);
  if (state === "UNDER_REVIEW") return "PENDING VERIFICATION";
  if (state === "AWAITING") return "AWAITING PAYMENT";
  if (state === "REJECTED") return "REJECTED";
  return p.paymentStatus;
}

const shotUrl = (paymentId: string, attemptId?: string) =>
  `/api/admin/finance/screenshot/${encodeURIComponent(paymentId)}${attemptId ? `?attempt=${encodeURIComponent(attemptId)}` : ""}`;

export function FinanceManagerClient({ payments, totals }: { payments: PaymentItem[]; totals: Totals }) {
  const router = useRouter();
  const [view, setView] = useState<View>("PENDING");
  const [currency, setCurrency] = useState("ALL");
  const [search, setSearch] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [attemptId, setAttemptId] = useState<string | undefined>();
  const [confirming, setConfirming] = useState<"APPROVE" | "REJECT" | "REFUND" | null>(null);
  const [notes, setNotes] = useState("");
  const [refundAmount, setRefundAmount] = useState("");
  const [refundRef, setRefundRef] = useState("");

  const open = payments.find((p) => p.id === openId) ?? null;
  const q = search.trim().toLowerCase();
  const filtered = payments.filter((p) => {
    if (view === "PENDING" && getPaymentState(p) !== "UNDER_REVIEW") return false;
    if (view === "VERIFIED" && p.paymentStatus !== "VERIFIED") return false;
    if (view === "REJECTED" && p.paymentStatus !== "FAILED") return false;
    if (currency !== "ALL" && p.currency !== currency) return false;
    if ((from || to) && !p.submittedAt) return false;
    if (from && istDay(p.submittedAt!) < from) return false;
    if (to && istDay(p.submittedAt!) > to) return false;
    return !q || [p.paperId, p.registrationId, p.authorName, p.authorEmail, p.transactionRef, p.invoiceNumber]
      .some((v) => v?.toLowerCase().includes(q));
  });

  const csvQuery = new URLSearchParams({ format: "csv", view, currency, q: search.trim(), from, to });

  function show(p: PaymentItem) {
    setOpenId(p.id);
    setZoom(1);
    setAttemptId(undefined);
    setConfirming(null);
    setNotes("");
    setMessage(null);
  }

  async function act(payload: Record<string, unknown>, done: string) {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/admin/finance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setMessage({ ok: false, text: data.message || "Action failed." });
      } else {
        const mailWarning = data.emailSent === false ? " The confirmation email was NOT sent; check the mail configuration." : "";
        setMessage({ ok: !mailWarning, text: done + mailWarning });
        setOpenId(null);
      }
      router.refresh();
    } catch {
      setMessage({ ok: false, text: "Network error. Refresh to check whether the action was applied." });
    } finally {
      setBusy(false);
    }
  }

  const banner = message && (
    <div role="status" className={`p-3 rounded-lg border text-sm font-medium ${message.ok ? "bg-emeraldAction-50 border-emeraldAction-100 text-emeraldAction-700" : "bg-red-50 border-red-200 text-red-700"}`}>
      {message.text}
    </div>
  );

  const cards: [string, string][] = [
    ["Verified Revenue (INR)", `₹${totals.inrVerified.toLocaleString("en-IN")}`],
    ["Verified Revenue (USD)", `$${totals.usdVerified.toLocaleString("en-US")}`],
    ["Pending Verification", String(totals.pendingCount)],
    ["Rejected / Disputed", String(totals.failedOrDisputedCount)],
    ["Refunded (INR | USD)", `₹${totals.inrRefunded.toLocaleString("en-IN")} | $${totals.usdRefunded.toLocaleString("en-US")}`],
  ];

  const details = (p: PaymentItem): [string, string][] => [
    ["Manuscript ID", p.paperId],
    ["Registration ID", p.registrationId],
    ["Author", p.authorName],
    ["Author email", p.authorEmail],
    ["Amount", `${p.currency} ${p.amount}${p.includeDoi ? " (incl. DOI)" : ""}`],
    ["UTR / Transaction ID", p.transactionRef || "—"],
    ["Payment date", p.paymentDate || "—"],
    ["Payment time", p.paymentTime || "—"],
    ["Payer name", p.payerName || "—"],
    ["Payer UPI ID", p.payerUpiId || "—"],
    ["Payment app", p.paymentApp ? PAYMENT_APPS[p.paymentApp as PaymentApp] ?? p.paymentApp : "—"],
    ["Submitted", istDateTime(p.submittedAt)],
  ];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
        {cards.map(([label, value]) => (
          <div key={label} className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
            <p className="text-[11px] font-bold uppercase text-slate-500">{label}</p>
            <p className="text-xl font-serif font-bold text-navy mt-1">{value}</p>
          </div>
        ))}
      </div>

      {!open && banner}

      <div className="flex flex-wrap gap-2" role="tablist">
        {VIEWS.map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={view === key} onClick={() => setView(key)} className={`${button} ${view === key ? "bg-navy text-white" : "bg-white border border-slate-300 text-navy"}`}>
            {label}
          </button>
        ))}
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex flex-wrap items-end gap-3">
        <input type="search" aria-label="Search payments" placeholder="Manuscript ID, author name / email, UTR, invoice #" value={search} onChange={(e) => setSearch(e.target.value)} className={`${input} flex-1 min-w-[220px]`} />
        <select aria-label="Currency" value={currency} onChange={(e) => setCurrency(e.target.value)} className={input}>
          <option value="ALL">All currencies</option>
          <option value="INR">INR</option>
          <option value="USD">USD</option>
        </select>
        <label className="text-[11px] text-slate-500">Submitted from<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={`${input} block`} /></label>
        <label className="text-[11px] text-slate-500">to<input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={`${input} block`} /></label>
        <a href={`/api/admin/finance?${csvQuery}`} className={`${button} bg-navy text-white`}>
          <FileSpreadsheet className="w-3.5 h-3.5" /> Export CSV
        </a>
      </div>

      {filtered.length === 0 && (
        <p className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">
          No payment records match these filters.
        </p>
      )}

      {filtered.map((p) => (
        <article key={p.id} className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex flex-col md:flex-row gap-4">
          {p.hasScreenshot && (
            <button type="button" onClick={() => show(p)} className="shrink-0 self-start" aria-label={`Open payment screenshot for ${p.paperId}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={shotUrl(p.id)} alt="" loading="lazy" className="w-24 h-32 object-cover rounded-lg border border-slate-200" />
            </button>
          )}
          <div className="flex-1 min-w-0 space-y-2">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <h3 className="text-sm font-serif font-bold text-navy">{p.title}</h3>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-surface border border-slate-200 text-navy">{statusLabel(p)}</span>
            </div>
            <dl className="grid grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
              {details(p).map(([k, v]) => (
                <div key={k} className="min-w-0"><dt className="text-slate-500">{k}</dt><dd className="font-semibold break-words">{v}</dd></div>
              ))}
            </dl>
            <button type="button" onClick={() => show(p)} className={`${button} border border-slate-300 text-navy`}>
              {getPaymentState(p) === "UNDER_REVIEW" ? "Review payment" : "View details"}
            </button>
          </div>
        </article>
      ))}

      {open && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-3" role="dialog" aria-modal="true" aria-label={`Payment details ${open.paperId}`}>
          <div className="bg-white rounded-2xl w-full max-w-5xl max-h-[92vh] overflow-y-auto p-5 space-y-4 shadow-xl">
            <div className="flex justify-between gap-3">
              <div>
                <h2 className="text-lg font-serif font-bold text-navy">{open.paperId} — {statusLabel(open)}</h2>
                <Link href={`/admin/submissions/${open.submissionId}`} className="text-xs text-navy underline">{open.title}</Link>
              </div>
              <button type="button" onClick={() => setOpenId(null)} aria-label="Close" className="self-start p-1"><X className="w-5 h-5" /></button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="space-y-2">
                {open.hasScreenshot || attemptId ? (
                  <>
                    <div className="flex gap-2">
                      <button type="button" onClick={() => setZoom((z) => Math.max(1, z - 0.5))} className={`${button} border border-slate-300`} aria-label="Zoom out"><ZoomOut className="w-3.5 h-3.5" /></button>
                      <button type="button" onClick={() => setZoom((z) => Math.min(4, z + 0.5))} className={`${button} border border-slate-300`} aria-label="Zoom in"><ZoomIn className="w-3.5 h-3.5" /></button>
                      <a href={`${shotUrl(open.id, attemptId)}${attemptId ? "&" : "?"}download=1`} className={`${button} border border-slate-300 text-navy`}><Download className="w-3.5 h-3.5" /> Download</a>
                    </div>
                    <div className="overflow-auto max-h-[60vh] border border-slate-200 rounded-lg bg-surface">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={shotUrl(open.id, attemptId)} alt="Payment screenshot submitted by the author" style={{ width: `${zoom * 100}%`, maxWidth: "none" }} />
                    </div>
                  </>
                ) : (
                  <p className="text-sm text-slate-500 border border-dashed border-slate-300 rounded-lg p-6">No screenshot on this record.</p>
                )}
              </div>

              <div className="space-y-3">
                <dl className="grid grid-cols-2 gap-2 text-xs">
                  {[
                    ...details(open),
                    ["Method", open.method],
                    ["Invoice", open.invoiceNumber || "—"],
                    ["Verified", open.verifiedAt ? `${istDateTime(open.verifiedAt)} by ${open.verifiedBy ?? "—"}` : "—"],
                    ["Refunded", open.refundAmount ? `${open.currency} ${open.refundAmount}` : "—"],
                    ["Author remarks", open.receiptNotes || "—"],
                    ["Admin remarks", open.reconciliationNotes || "—"],
                  ].map(([k, v]) => (
                    <div key={k} className="min-w-0"><dt className="text-slate-500">{k}</dt><dd className="font-semibold break-words">{v}</dd></div>
                  ))}
                </dl>

                {open.attempts.length > 0 && (
                  <div className="text-xs border-t border-slate-200 pt-2">
                    <p className="font-bold text-navy mb-1">Submission history</p>
                    <ul className="space-y-1">
                      {open.attempts.map((a) => (
                        <li key={a.id}>
                          #{a.attemptNumber} · {istDateTime(a.submittedAt)} · {a.transactionRef} · {open.currency} {a.amount} · <strong>{a.outcome}</strong>
                          {a.reviewedBy && ` by ${a.reviewedBy}`}{a.reviewNotes && `: ${a.reviewNotes}`}
                          {a.hasScreenshot && <button type="button" onClick={() => setAttemptId(a.id)} className="ml-2 underline text-navy">view proof</button>}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {banner}

                <div className="flex flex-wrap gap-2">
                  {getPaymentState(open) === "UNDER_REVIEW" && (
                    <>
                      <button type="button" onClick={() => { setConfirming("APPROVE"); setNotes(""); }} className={`${button} bg-emeraldAction text-white`}>Approve payment</button>
                      <button type="button" onClick={() => { setConfirming("REJECT"); setNotes(""); }} className={`${button} border border-red-300 text-red-700`}>Reject payment</button>
                    </>
                  )}
                  {["VERIFIED", "PARTIALLY_REFUNDED"].includes(open.paymentStatus) && (
                    <button type="button" onClick={() => { setConfirming("REFUND"); setNotes(""); setRefundAmount(open.amount); setRefundRef(""); }} className={`${button} border border-red-300 text-red-700`}>Record refund</button>
                  )}
                  {open.invoiceNumber && (
                    <a href={`/api/payments/${encodeURIComponent(open.id)}/invoice`} className={`${button} bg-gold text-white`}>Invoice PDF</a>
                  )}
                </div>

                {confirming && (
                  <form
                    className="space-y-2 border border-slate-200 rounded-lg p-3 bg-surface"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (confirming === "APPROVE") {
                        void act({ action: "APPROVE_UTR", paymentId: open.id, notes }, "Payment approved and invoice issued.");
                      } else if (confirming === "REJECT") {
                        void act({ action: "REJECT_UTR", paymentId: open.id, notes }, "Payment rejected and the author notified.");
                      } else {
                        void act({ action: "RECORD_REFUND", paymentId: open.id, refundAmount: Number(refundAmount), refundRef, refundReason: notes }, "Refund recorded.");
                      }
                    }}
                  >
                    <p className="text-xs font-semibold text-navy">
                      {confirming === "APPROVE"
                        ? `Confirm: ${open.currency} ${open.amount} with reference ${open.transactionRef} has reached the journal's account. This cannot be undone.`
                        : confirming === "REJECT"
                          ? "The reason is shown and emailed to the author."
                          : "Record money already returned to the author."}
                    </p>
                    {confirming === "REFUND" && (
                      <div className="flex gap-2">
                        <input aria-label="Refund amount" type="number" step="0.01" min="0.01" max={open.amount} required value={refundAmount} onChange={(e) => setRefundAmount(e.target.value)} className={input} />
                        <input aria-label="Refund reference" placeholder="Refund reference" value={refundRef} onChange={(e) => setRefundRef(e.target.value)} className={input} />
                      </div>
                    )}
                    <textarea
                      aria-label={confirming === "APPROVE" ? "Verification note" : "Reason"}
                      placeholder={confirming === "APPROVE" ? "Internal note (optional)" : "Reason (required)"}
                      required={confirming !== "APPROVE"}
                      minLength={confirming === "APPROVE" ? undefined : 5}
                      maxLength={500}
                      rows={3}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      className={`${input} w-full`}
                    />
                    <div className="flex gap-2">
                      <button type="submit" disabled={busy} className={`${button} ${confirming === "APPROVE" ? "bg-emeraldAction" : "bg-red-600"} text-white`}>
                        {busy ? "Working…" : `Confirm ${confirming.toLowerCase()}`}
                      </button>
                      <button type="button" onClick={() => setConfirming(null)} className={`${button} border border-slate-300`}>Cancel</button>
                    </div>
                  </form>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
