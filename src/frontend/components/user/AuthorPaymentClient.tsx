"use client";

import { useEffect, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Copy, Download, ExternalLink, Upload, X } from "lucide-react";
import {
  DECLARATION_TEXT,
  MAX_PROOF_BYTES,
  PAYMENT_APPS,
} from "@backend/services/payment-state";

export interface PaymentQuote {
  amount: number;
  upiUri: string;
  qrDataUrl: string;
}

interface Props {
  submissionId: string;
  journalName: string;
  paperId: string;
  registrationId: string;
  title: string;
  authorName: string;
  authorEmail: string;
  editorEmail: string;
  currency: "INR" | "USD";
  baseAmount: number;
  doiAmount: number;
  /** null when UPI cannot be offered (USD author, or UPI not configured). */
  upi: { upiId: string; payeeName: string; base: PaymentQuote; withDoi: PaymentQuote } | null;
  defaults: { includeDoi: boolean; payerName: string };
}

const inputClass =
  "w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-navy read-only:bg-slate-100 read-only:text-slate-600";
const pillClass =
  "inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-slate-300 bg-white text-xs font-semibold text-navy hover:border-navy";

function Field({ id, label, required, children }: {
  id: string;
  label: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label htmlFor={id} className="block text-xs font-semibold text-navy mb-1">
        {label} {required && <span className="text-red-600">*</span>}
      </label>
      {children}
    </div>
  );
}

export function AuthorPaymentClient(props: Props) {
  const { upi, currency } = props;
  const symbol = currency === "INR" ? "₹" : "$";
  const [includeDoi, setIncludeDoi] = useState(props.defaults.includeDoi);
  const [copied, setCopied] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [today, setToday] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);

  const total = props.baseAmount + (includeDoi ? props.doiAmount : 0);
  const quote = upi ? (includeDoi ? upi.withDoi : upi.base) : null;

  useEffect(() => {
    setToday(new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }));
  }, []);

  useEffect(() => {
    if (!file) return setPreview("");
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  async function copyUpiId() {
    if (!upi) return;
    try {
      await navigator.clipboard.writeText(upi.upiId);
      setCopied("Copied");
    } catch {
      setCopied("Copy failed. Select the ID and copy it.");
    }
    setTimeout(() => setCopied(""), 2500);
  }

  function clearFile() {
    setFile(null);
    if (fileInput.current) fileInput.current.value = "";
  }

  function chooseFile(next: File | undefined) {
    setError("");
    if (!next) return;
    if (!/\.(png|jpe?g)$/i.test(next.name) || !["image/png", "image/jpeg"].includes(next.type)) {
      clearFile();
      return setError("Screenshot must be a PNG, JPG or JPEG file.");
    }
    if (next.size > MAX_PROOF_BYTES) {
      clearFile();
      return setError("Screenshot must be at most 5 MB.");
    }
    setFile(next);
  }

  // XMLHttpRequest because fetch() cannot report upload progress.
  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    if (!file) return setError("Upload your payment screenshot.");

    const body = new FormData(e.currentTarget);
    body.set("submissionId", props.submissionId);
    body.set("includeDoi", String(includeDoi));
    body.set("screenshot", file);

    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/user/payments/submit-utr");
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable) setProgress(Math.round((ev.loaded / ev.total) * 100));
    };
    xhr.onload = () => {
      setProgress(null);
      let data: { success?: boolean; message?: string } = {};
      try {
        data = JSON.parse(xhr.responseText);
      } catch {
        // Non-JSON error page; handled below.
      }
      if (xhr.status === 200 && data.success) setSuccess(data.message!);
      else setError(data.message || "Submission failed. Please try again.");
    };
    xhr.onerror = () => {
      setProgress(null);
      setError("Network error. Check your connection and try again.");
    };
    setProgress(0);
    xhr.send(body);
  }

  if (success) {
    return (
      <div role="status" className="liquid-glass rounded-2xl border border-emeraldAction-100 p-8 text-center space-y-4">
        <CheckCircle2 className="w-10 h-10 text-emeraldAction mx-auto" />
        <p className="text-sm text-slate-700 max-w-xl mx-auto">{success}</p>
        {/* Full navigation so the dashboard is read fresh from the server. */}
        <a href="/dashboard" className={pillClass}>Go to My Dashboard</a>
      </div>
    );
  }

  const readOnly = (id: string, label: string, value: string) => (
    <Field id={id} label={label}>
      <input id={id} readOnly value={value} className={inputClass} />
    </Field>
  );

  return (
    <div className="space-y-6">
      <section className="liquid-glass rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="border-b border-slate-200/70 pb-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-gold-700">{props.journalName}</p>
          <h2 className="text-lg font-serif font-bold text-navy mt-1">{props.title}</h2>
          <dl className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
            {[
              ["Manuscript ID", props.paperId],
              ["Registration ID", props.registrationId],
              ["Author", props.authorName],
            ].map(([k, v]) => (
              <div key={k}>
                <dt className="text-slate-500">{k}</dt>
                <dd className="font-semibold text-navy break-words">{v}</dd>
              </div>
            ))}
          </dl>
        </div>

        <label className="flex items-center gap-2.5 text-sm font-medium text-navy cursor-pointer">
          <input type="checkbox" checked={includeDoi} onChange={(e) => setIncludeDoi(e.target.checked)} className="h-4 w-4" />
          <span>Add optional DOI (+{symbol}{props.doiAmount})</span>
        </label>

        <dl className="text-sm space-y-1">
          <div className="flex justify-between"><dt>Publication charge</dt><dd>{symbol}{props.baseAmount}</dd></div>
          <div className="flex justify-between"><dt>DOI charge</dt><dd>{symbol}{includeDoi ? props.doiAmount : 0}</dd></div>
          <div className="flex justify-between border-t border-slate-200 pt-2 text-lg font-serif font-bold text-emeraldAction-700">
            <dt>Total payable</dt><dd>{symbol}{total} {currency}</dd>
          </div>
        </dl>
      </section>

      {!upi || !quote ? (
        <section className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900 space-y-2">
          <h3 className="font-serif font-bold text-base">
            {currency === "USD" ? "International payment" : "Online payment is temporarily unavailable"}
          </h3>
          <p>
            {currency === "USD"
              ? "UPI accepts Indian Rupees only, so no QR code is shown for a US dollar fee."
              : "The official UPI details have not been set up yet. Please do not send money to any other account."}{" "}
            Please email <a className="font-semibold underline" href={`mailto:${props.editorEmail}?subject=${encodeURIComponent(`APC payment ${props.paperId}`)}`}>{props.editorEmail}</a>{" "}
            quoting <strong>{props.paperId}</strong>.
          </p>
        </section>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-5 liquid-glass rounded-2xl p-5 sm:p-6 space-y-4 text-center">
            <h3 className="text-lg font-serif font-bold text-navy">1. Pay by UPI</h3>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={quote.qrDataUrl} alt={`UPI QR code for ₹${quote.amount}, reference ${props.paperId}`} className="w-64 h-64 mx-auto rounded-xl border border-slate-200 bg-white" />
            <p className="text-sm text-navy"><strong>₹{quote.amount}</strong> to <strong>{upi.payeeName}</strong></p>
            <p className="font-mono text-sm font-bold text-navy break-all select-all">{upi.upiId}</p>
            <div className="flex flex-wrap justify-center gap-2">
              <button type="button" onClick={copyUpiId} className={pillClass}><Copy className="w-3.5 h-3.5" /> Copy UPI ID</button>
              <a href={quote.qrDataUrl} download={`upi-qr-${props.paperId}-${quote.amount}.png`} className={pillClass}><Download className="w-3.5 h-3.5" /> Download QR</a>
              <a href={quote.upiUri} className={pillClass}><ExternalLink className="w-3.5 h-3.5" /> Open UPI app</a>
            </div>
            <p aria-live="polite" className="text-xs text-emeraldAction-700 min-h-4">{copied}</p>
            <ol className="text-left text-xs text-slate-600 list-decimal pl-4 space-y-1">
              <li>Scan the QR code, or pay the UPI ID above from any UPI app. &ldquo;Open UPI app&rdquo; works on most phones only.</li>
              <li>Check the payee name and pay exactly ₹{quote.amount}. Keep <strong>{props.paperId}</strong> as the note.</li>
              <li>Take a screenshot showing the amount, date and UTR / Transaction ID.</li>
              <li>Fill in the confirmation form. Payment is verified only after an administrator approves it.</li>
            </ol>
          </section>

          <form onSubmit={handleSubmit} className="lg:col-span-7 liquid-glass rounded-2xl p-5 sm:p-6 space-y-5">
            <h3 className="text-lg font-serif font-bold text-navy">2. Confirm your payment</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {readOnly("c-paper", "Manuscript ID", props.paperId)}
              {readOnly("c-reg", "Registration ID", props.registrationId)}
              {readOnly("c-author", "Author name", props.authorName)}
              {readOnly("c-email", "Author email", props.authorEmail)}
              {readOnly("c-amount", "Payment amount", String(total))}
              {readOnly("c-currency", "Currency", currency)}
              {readOnly("c-method", "Payment method", "UPI")}
              <Field id="transactionRef" label="Transaction ID / UTR number" required>
                <input id="transactionRef" name="transactionRef" required pattern="\s*[A-Za-z0-9\-]{6,35}\s*" title="6-35 letters or digits" autoComplete="off" className={inputClass} />
              </Field>
              <Field id="paymentDate" label="Payment date" required>
                <input id="paymentDate" name="paymentDate" type="date" required max={today} className={inputClass} />
              </Field>
              <Field id="paymentTime" label="Payment time (optional)">
                <input id="paymentTime" name="paymentTime" type="time" className={inputClass} />
              </Field>
              <Field id="payerName" label="Payer name" required>
                <input id="payerName" name="payerName" required minLength={2} maxLength={120} defaultValue={props.defaults.payerName} className={inputClass} />
              </Field>
              <Field id="payerUpiId" label="Payer UPI ID (optional)">
                <input id="payerUpiId" name="payerUpiId" placeholder="name@bank" className={inputClass} />
              </Field>
              <Field id="paymentApp" label="Bank or UPI application used" required>
                <select id="paymentApp" name="paymentApp" required defaultValue="" className={inputClass}>
                  <option value="" disabled>Select…</option>
                  {Object.entries(PAYMENT_APPS).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </select>
              </Field>
            </div>

            <Field id="receiptNotes" label="Additional remarks (optional)">
              <textarea id="receiptNotes" name="receiptNotes" rows={2} maxLength={500} className={inputClass} />
            </Field>

            <Field id="screenshot" label="Payment screenshot (PNG or JPG, max 5 MB)" required>
              <input ref={fileInput} id="screenshot" type="file" accept=".png,.jpg,.jpeg,image/png,image/jpeg" onChange={(e) => chooseFile(e.target.files?.[0])} className="block w-full text-sm file:mr-3 file:rounded-full file:border-0 file:bg-navy file:px-4 file:py-2 file:text-xs file:font-semibold file:text-white" />
              {preview && (
                <div className="mt-3 flex items-start gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={preview} alt="Preview of your payment screenshot" className="max-h-48 rounded-lg border border-slate-200" />
                  <button type="button" onClick={clearFile} className={pillClass}><X className="w-3.5 h-3.5" /> Remove</button>
                </div>
              )}
            </Field>

            <label className="flex items-start gap-2.5 text-xs text-slate-700">
              <input type="checkbox" name="declaration" value="true" required className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{DECLARATION_TEXT}</span>
            </label>

            {error && (
              <div role="alert" className="p-3 rounded-xl border border-red-200 bg-red-50 text-red-700 text-sm flex gap-2">
                <AlertCircle className="w-5 h-5 shrink-0" /> <span>{error}</span>
              </div>
            )}
            {progress !== null && (
              <div>
                <progress value={progress} max={100} className="w-full" aria-label="Upload progress" />
                <p className="text-xs text-slate-600">{progress < 100 ? `Uploading ${progress}%` : "Saving…"}</p>
              </div>
            )}
            <button type="submit" disabled={progress !== null} className="liquid-btn inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-emeraldAction hover:bg-emeraldAction-700 disabled:opacity-60 text-white text-sm font-semibold">
              <Upload className="w-4 h-4" /> {progress !== null ? "Submitting…" : "Submit for verification"}
            </button>
          </form>
        </div>
      )}

      <p className="text-xs text-slate-600">
        Publication forms:{" "}
        <a href="/templates/copyright-form.pdf" download className="text-navy font-semibold underline">Copyright Form</a>
        {" · "}
        <a href="/templates/undertaking-form.pdf" download className="text-navy font-semibold underline">Undertaking Form</a>
        . Email the signed copies to {props.editorEmail}.
      </p>
    </div>
  );
}
