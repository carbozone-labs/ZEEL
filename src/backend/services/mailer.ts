import crypto from "crypto";
import { Resend } from "resend";
import nodemailer from "nodemailer";
import { prisma } from "@backend/utils/prisma";
import { getJournalConfig } from "@backend/data/journal-data";
import { calculateApc, currencyForCountry } from "@backend/services/fees";
import { getUpiConfig } from "@backend/services/upi";

export interface SubmissionEmailData {
  paperId: string;
  registrationId: string;
  title: string;
  researchArea: string;
  language: string;
  correspondingAuthorName: string;
  correspondingAuthorEmail: string;
  submittedAt: Date;
}

export interface StatusEmailData {
  paperId: string;
  registrationId: string;
  title: string;
  newStatus: string;
  remarks?: string;
  correspondingAuthorName: string;
  correspondingAuthorEmail: string;
}

export interface AcceptanceEmailData {
  submissionId: string;
  paperId: string;
  registrationId: string;
  title: string;
  country: string;
  remarks?: string | null;
  correspondingAuthorName: string;
  correspondingAuthorEmail: string;
  forceResend?: boolean;
}

export interface MailDispatchResult {
  sent: boolean;
  configured: boolean;
  provider?: "SMTP" | "RESEND";
  messageId?: string;
  deduplicated?: boolean;
  error?: string;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function htmlToPlainText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<\/(p|div|h1|h2|h3|h4|li|tr)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<td[^>]*>/gi, " | ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function withTransientRetry<T>(
  fn: () => Promise<T>,
  attempts = 3
): Promise<T> {
  let lastError: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (i < attempts - 1) {
        await new Promise((r) => setTimeout(r, 400 * (i + 1)));
      }
    }
  }
  throw lastError;
}

function buildAuthorReceiptHtml(data: SubmissionEmailData): string {
  const siteUrl = getNormalizedSiteUrl();
  const dashboardUrl = `${siteUrl}/dashboard`;
  const submittedDate = data.submittedAt.toLocaleDateString("en-IN", {
    dateStyle: "medium",
    timeZone: "Asia/Kolkata",
  });
  return `
    <div style="font-family: Arial, sans-serif; color: #1e293b; max-width: 640px; margin: 0 auto; border: 1px solid #cbd5e1; border-radius: 8px; overflow: hidden;">
      <div style="background-color: #0F2942; color: #ffffff; padding: 20px 24px; border-bottom: 4px solid #C88A1E;">
        <h2 style="margin: 0; font-size: 20px;">Manuscript Submission Confirmed</h2>
        <p style="margin: 4px 0 0; font-size: 13px; color: #e2e8f0;">ZEEL MULTIDISCIPLINARY RESEARCH JOURNAL (Zeel Journal)</p>
      </div>
      <div style="padding: 24px; background-color: #ffffff;">
        <p style="margin-top: 0;">Dear <strong>${escapeHtml(data.correspondingAuthorName)}</strong>,</p>
        <p>Thank you for submitting your manuscript to Zeel Journal. Your submission has been logged for editorial screening and double-blind peer review.</p>
        <table style="width: 100%; border-collapse: collapse; margin: 18px 0; font-size: 14px;">
          <tr><td style="padding: 8px 12px; border: 1px solid #e2e8f0; background: #f8fafc; font-weight: bold;">Paper ID</td><td style="padding: 8px 12px; border: 1px solid #e2e8f0; font-weight: bold; color: #0F2942;">${escapeHtml(data.paperId)}</td></tr>
          <tr><td style="padding: 8px 12px; border: 1px solid #e2e8f0; background: #f8fafc; font-weight: bold;">Registration ID</td><td style="padding: 8px 12px; border: 1px solid #e2e8f0; font-weight: bold; color: #0D7A5F;">${escapeHtml(data.registrationId)}</td></tr>
          <tr><td style="padding: 8px 12px; border: 1px solid #e2e8f0; background: #f8fafc; font-weight: bold;">Manuscript Title</td><td style="padding: 8px 12px; border: 1px solid #e2e8f0;">${escapeHtml(data.title)}</td></tr>
          <tr><td style="padding: 8px 12px; border: 1px solid #e2e8f0; background: #f8fafc; font-weight: bold;">Research Area</td><td style="padding: 8px 12px; border: 1px solid #e2e8f0;">${escapeHtml(data.researchArea)} (${escapeHtml(data.language)})</td></tr>
          <tr><td style="padding: 8px 12px; border: 1px solid #e2e8f0; background: #f8fafc; font-weight: bold;">Submission Date</td><td style="padding: 8px 12px; border: 1px solid #e2e8f0;">${escapeHtml(submittedDate)}</td></tr>
        </table>
        <p style="margin: 16px 0 0;">
          <a href="${escapeHtml(dashboardUrl)}" style="display: inline-block; background-color: #0F2942; color: #ffffff; text-decoration: none; font-weight: bold; font-size: 13px; padding: 10px 20px; border-radius: 6px;">Open Author Dashboard</a>
        </p>
      </div>
    </div>
  `;
}

function buildEditorAlertHtml(data: SubmissionEmailData): string {
  return `
    <div style="font-family: Arial, sans-serif; color: #1e293b; max-width: 640px; margin: 0 auto;">
      <h2 style="color: #0F2942;">New Manuscript Submission: ${escapeHtml(data.paperId)}</h2>
      <p><strong>Registration ID:</strong> ${escapeHtml(data.registrationId)}</p>
      <p><strong>Title:</strong> ${escapeHtml(data.title)}</p>
      <p><strong>Corresponding Author:</strong> ${escapeHtml(data.correspondingAuthorName)} (${escapeHtml(data.correspondingAuthorEmail)})</p>
    </div>
  `;
}

function buildStatusEmailHtml(data: StatusEmailData): string {
  const isAccepted = data.newStatus === "ACCEPTED";
  const isRevision = data.newStatus === "REVISION_REQUIRED";
  const isRejected = data.newStatus === "REJECTED";
  const siteUrl = getNormalizedSiteUrl();
  const dashboardUrl = `${siteUrl}/dashboard`;
  const friendlyStatus = data.newStatus.replace(/_/g, " ");

  return `
    <div style="font-family: Arial, sans-serif; color: #1e293b; max-width: 640px; margin: 0 auto; border: 1px solid #cbd5e1; border-radius: 8px; overflow: hidden;">
      <div style="background-color: #0F2942; color: #ffffff; padding: 20px 24px; border-bottom: 4px solid #C88A1E;">
        <h2 style="margin: 0; font-size: 20px;">Editorial Decision Update: ${escapeHtml(friendlyStatus)}</h2>
        <p style="margin: 4px 0 0; font-size: 13px; color: #e2e8f0;">Paper ID: ${escapeHtml(data.paperId)} | Reg ID: ${escapeHtml(data.registrationId)}</p>
      </div>
      <div style="padding: 24px; background-color: #ffffff;">
        <p>Dear <strong>${escapeHtml(data.correspondingAuthorName)}</strong>,</p>
        <p>${
          isRejected
            ? `Thank you for submitting your manuscript <em>"${escapeHtml(data.title)}"</em> to ZEEL Multidisciplinary Research Journal. After careful editorial and peer-review evaluation, we regret to inform you that the manuscript has not been selected for publication at this time.`
            : isRevision
              ? `Following peer review of your manuscript <em>"${escapeHtml(data.title)}"</em>, the Editorial Board has requested a <strong>revision</strong> before a final decision can be made.`
              : `The editorial status for your manuscript <em>"${escapeHtml(data.title)}"</em> has been updated to <strong>${escapeHtml(friendlyStatus)}</strong>.`
        }</p>
        ${data.remarks ? `<div style="background: #f8fafc; border-left: 4px solid #C88A1E; padding: 12px 16px; margin: 16px 0; font-size: 14px; white-space: pre-line;"><strong>Editorial / Reviewer Remarks:</strong><br/>${escapeHtml(data.remarks)}</div>` : ""}
        ${
          isRevision
            ? `<div style="background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 6px; padding: 16px; margin-top: 16px; font-size: 14px;">
                <strong style="color: #0F2942;">Revision Submission Instructions:</strong>
                <ol style="margin: 8px 0 0; padding-left: 18px; line-height: 1.6;">
                  <li>Address all reviewer and editorial comments carefully in your revised manuscript (.doc/.docx).</li>
                  <li>Prepare a point-by-point Response to Reviewers document (optional but recommended).</li>
                  <li>Sign in to your <a href="${escapeHtml(dashboardUrl)}" style="color: #0F2942; font-weight: bold;">Author Dashboard</a> and upload the revised manuscript.</li>
                </ol>
              </div>`
            : ""
        }
        ${
          isAccepted
            ? `<div style="background: #E8F5F1; border: 1px solid #C7E7DE; border-radius: 6px; padding: 16px; margin-top: 16px; font-size: 14px;">
                <strong style="color: #095D48;">Next Steps for Final Publication:</strong>
                <ol style="margin: 8px 0 0; padding-left: 18px; line-height: 1.6;">
                  <li>Sign in to your <a href="${escapeHtml(dashboardUrl)}" style="color: #0F2942; font-weight: bold;">Author Dashboard</a> to complete the Article Processing Charge (APC) via UPI and upload your payment screenshot.</li>
                  <li>Download, sign, and upload the <a href="${escapeHtml(siteUrl)}/templates/copyright-form.pdf">Copyright Transfer Form</a> directly in your Author Dashboard.</li>
                </ol>
              </div>`
            : ""
        }
        <p style="margin: 18px 0 0;">
          <a href="${escapeHtml(dashboardUrl)}" style="display: inline-block; background-color: #0F2942; color: #ffffff; text-decoration: none; font-weight: bold; font-size: 13px; padding: 10px 20px; border-radius: 6px;">Open Author Dashboard</a>
        </p>
      </div>
    </div>
  `;
}

function buildIdempotencyKey(
  templateKey: string,
  recipient: string,
  uniqueSeed?: string
): string {
  const raw = `${templateKey}:${recipient.toLowerCase()}:${uniqueSeed || crypto.randomUUID()}`;
  return crypto.createHash("sha256").update(raw).digest("hex").slice(0, 48);
}

async function tryUpsertEmailLog(params: {
  recipient: string;
  subject: string;
  templateKey: string;
  provider: "SMTP" | "RESEND";
  idempotencyKey: string;
  status: "QUEUED" | "SENT" | "FAILED";
  submissionId?: string | null;
  paperId?: string | null;
  htmlBody?: string | null;
  providerMessageId?: string | null;
  errorMessage?: string | null;
}) {
  try {
    await prisma.emailLog.upsert({
      where: { idempotencyKey: params.idempotencyKey },
      update: {
        provider: params.provider,
        status: params.status,
        submissionId: params.submissionId ?? undefined,
        paperId: params.paperId ?? undefined,
        htmlBody: params.htmlBody ?? undefined,
        providerMessageId: params.providerMessageId ?? undefined,
        errorMessage: params.errorMessage ?? null,
        sentAt: params.status === "SENT" ? new Date() : undefined,
      },
      create: {
        recipient: params.recipient,
        subject: params.subject,
        templateKey: params.templateKey,
        submissionId: params.submissionId ?? null,
        paperId: params.paperId ?? null,
        htmlBody: params.htmlBody ?? null,
        provider: params.provider,
        status: params.status,
        idempotencyKey: params.idempotencyKey,
        providerMessageId: params.providerMessageId ?? null,
        errorMessage: params.errorMessage ?? null,
        sentAt: params.status === "SENT" ? new Date() : null,
      },
    });
  } catch (dbErr) {
    console.warn("[Mailer] Unable to persist EmailLog entry:", {
      templateKey: params.templateKey,
      reason: dbErr instanceof Error ? dbErr.message : "Database unavailable",
    });
  }
}

export async function sendSingleEmail(params: {
  to: string;
  subject: string;
  html: string;
  text?: string;
  templateKey?: string;
  idempotencyKey?: string;
  submissionId?: string;
  paperId?: string;
  forceResend?: boolean;
  attachments?: { filename: string; content: Buffer }[];
}): Promise<MailDispatchResult> {
  const templateKey = params.templateKey || "transactional";
  const idempotencyKey =
    params.idempotencyKey || buildIdempotencyKey(templateKey, params.to);
  const plainText = params.text || htmlToPlainText(params.html);
  const from =
    process.env.RESEND_FROM_EMAIL ||
    process.env.MAIL_FROM ||
    (process.env.EDITOR_EMAIL ? `Editorial Office <${process.env.EDITOR_EMAIL}>` : "Editorial Office <noreply@zeeljournal.org>");

  if (!params.forceResend) {
    try {
      const existing = await prisma.emailLog.findUnique({
        where: { idempotencyKey },
      });
      if (existing?.status === "SENT") {
        return {
          sent: true,
          configured: true,
          provider: existing.provider,
          messageId: existing.providerMessageId ?? undefined,
          deduplicated: true,
        };
      }
    } catch {
      // Continue if EmailLog table or DB is unavailable
    }
  }

  const baseLog = {
    recipient: params.to,
    subject: params.subject,
    templateKey,
    idempotencyKey,
    submissionId: params.submissionId ?? null,
    paperId: params.paperId ?? null,
    htmlBody: params.html,
  };

  // Primary transport: Gmail SMTP via App Password
  const gmailUser = process.env.GMAIL_USER?.trim();
  const gmailPass = process.env.GMAIL_APP_PASSWORD?.replace(/\s/g, "");
  const gmailFromName =
    process.env.GMAIL_FROM_NAME?.trim() || "ZEEL Multidisciplinary Research Journal";
  const resendKey = process.env.RESEND_API_KEY?.trim();

  let gmailError: string | null = null;
  if (gmailUser && gmailPass && !resendKey) {
    try {
      const transport = nodemailer.createTransport({
        service: "gmail",
        auth: { user: gmailUser, pass: gmailPass },
        connectionTimeout: 6000,
        greetingTimeout: 6000,
        socketTimeout: 8000,
      });
      const info = await withTransientRetry(() =>
        transport.sendMail({
          from: `"${gmailFromName.replace(/"/g, "")}" <${gmailUser}>`,
          to: params.to,
          subject: params.subject,
          html: params.html,
          text: plainText,
          attachments: params.attachments,
        })
      );
      await tryUpsertEmailLog({
        ...baseLog,
        provider: "SMTP",
        status: "SENT",
        providerMessageId: info.messageId,
      });
      return { sent: true, configured: true, provider: "SMTP", messageId: info.messageId };
    } catch (err) {
      gmailError = err instanceof Error ? err.message : "Unknown Gmail SMTP error";
      console.error("[Mailer] Gmail SMTP send failed:", gmailError);
      if (!resendKey) {
        await tryUpsertEmailLog({
          ...baseLog,
          provider: "SMTP",
          status: "FAILED",
          errorMessage: gmailError,
        });
        return { sent: false, configured: true, provider: "SMTP", error: gmailError };
      }
    }
  }

  if (!resendKey) {
    const errorMsg = gmailError || "Neither Gmail SMTP nor RESEND_API_KEY is configured.";
    await tryUpsertEmailLog({
      ...baseLog,
      provider: gmailUser ? "SMTP" : "RESEND",
      status: "FAILED",
      errorMessage: errorMsg,
    });

    if (process.env.NODE_ENV === "production") {
      console.error("[Mailer] Fail-closed: Email transport missing in production.", {
        to: params.to,
        templateKey,
      });
    } else {
      console.info("[Mailer Dev] Delivery skipped — email transport unconfigured.", {
        to: params.to,
        templateKey,
      });
    }

    return {
      sent: false,
      configured: false,
      error: errorMsg,
    };
  }

  await tryUpsertEmailLog({
    ...baseLog,
    provider: "RESEND",
    status: "QUEUED",
  });

  try {
    const resend = new Resend(resendKey);
    const { data, error } = await withTransientRetry(() =>
      resend.emails.send(
        {
          from,
          to: [params.to],
          subject: params.subject,
          html: params.html,
          text: plainText,
          ...(params.attachments?.length
            ? {
                attachments: params.attachments.map((a) => ({
                  filename: a.filename,
                  content: a.content,
                })),
              }
            : {}),
        },
        params.forceResend ? undefined : { idempotencyKey }
      )
    );

    if (error) {
      const combinedErr = gmailError ? `Gmail: ${gmailError} | Resend: ${error.message}` : error.message;
      await tryUpsertEmailLog({
        ...baseLog,
        provider: "RESEND",
        status: "FAILED",
        errorMessage: combinedErr,
      });
      return {
        sent: false,
        configured: true,
        provider: "RESEND",
        error: combinedErr,
      };
    }

    await tryUpsertEmailLog({
      ...baseLog,
      provider: "RESEND",
      status: "SENT",
      providerMessageId: data?.id ?? null,
    });

    return {
      sent: true,
      configured: true,
      provider: "RESEND",
      messageId: data?.id,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown Resend error";
    const combinedErr = gmailError ? `Gmail: ${gmailError} | Resend: ${message}` : message;
    await tryUpsertEmailLog({
      ...baseLog,
      provider: "RESEND",
      status: "FAILED",
      errorMessage: combinedErr,
    });
    return {
      sent: false,
      configured: true,
      provider: "RESEND",
      error: combinedErr,
    };
  }
}

export async function sendSubmissionEmails(
  data: SubmissionEmailData
): Promise<MailDispatchResult> {
  const config = await getJournalConfig();
  const editorEmail = process.env.EDITOR_EMAIL || config.contactEmail;
  const results = await Promise.all([
    sendSingleEmail({
      to: data.correspondingAuthorEmail,
      subject: `[${data.paperId}] Manuscript Submission Receipt — Zeel Journal`,
      html: buildAuthorReceiptHtml(data),
      templateKey: "submission_author_receipt",
      idempotencyKey: buildIdempotencyKey(
        "submission_author_receipt",
        data.correspondingAuthorEmail,
        data.paperId
      ),
    }),
    sendSingleEmail({
      to: editorEmail,
      subject: `New Submission Received: ${data.paperId} (${data.registrationId})`,
      html: buildEditorAlertHtml(data),
      templateKey: "submission_editor_alert",
      idempotencyKey: buildIdempotencyKey(
        "submission_editor_alert",
        editorEmail,
        data.paperId
      ),
    }),
  ]);

  const configured = results.every((r) => r.configured);
  const sent = results.every((r) => r.sent);
  const error = results.find((r) => r.error)?.error;
  return { sent, configured, ...(error ? { error } : {}) };
}

export const ACCEPTANCE_EMAIL_SUBJECT =
  "Congratulations! Your Research Paper Has Been Accepted – ZEEL Multidisciplinary Research Journal";

function getNormalizedSiteUrl(): string {
  const raw = (process.env.NEXT_PUBLIC_SITE_URL || "https://zeeljournal.org").trim().replace(/\/$/, "");
  return raw.startsWith("http://") || raw.startsWith("https://") ? raw : `https://${raw}`;
}

export async function sendAcceptanceEmail(
  data: AcceptanceEmailData
): Promise<MailDispatchResult> {
  const siteUrl = getNormalizedSiteUrl();
  const [config, payment, upiConfig] = await Promise.all([
    getJournalConfig(),
    prisma.submissionPayment.findUnique({
      where: { submissionId: data.submissionId },
      select: { currency: true, amount: true, includeDoi: true },
    }),
    getUpiConfig(),
  ]);

  const currency = payment?.currency ?? currencyForCountry(data.country);
  const amountNumber = payment
    ? Number(payment.amount)
    : calculateApc(currency, false);
  const formattedAmount =
    currency === "INR"
      ? `₹${amountNumber.toLocaleString("en-IN")} INR`
      : `$${amountNumber.toLocaleString("en-US")} USD`;
  const acceptanceDate = new Date().toLocaleDateString("en-IN", {
    dateStyle: "medium",
    timeZone: "Asia/Kolkata",
  });

  const payUrl = `${siteUrl}/dashboard/pay/${encodeURIComponent(data.submissionId)}`;
  const dashboardUrl = `${siteUrl}/dashboard/submissions/${encodeURIComponent(data.submissionId)}`;
  const copyrightFormUrl = `${siteUrl}/templates/copyright-form.pdf`;

  const isIndianAuthor = currency === "INR";
  const upiDetailsHtml =
    isIndianAuthor && upiConfig
      ? `<div style="margin:10px 0 0;padding:10px 12px;background:#ffffff;border:1px solid #bbf7d0;border-radius:8px;font-size:13px;color:#0f172a;">
          <div><strong>UPI ID:</strong> <span style="font-family:monospace;">${escapeHtml(upiConfig.upiId)}</span></div>
          <div><strong>Payee Name:</strong> ${escapeHtml(upiConfig.payeeName)}</div>
          <div style="margin-top:4px;font-size:12px;color:#475569;">Scan the UPI QR code in your Author Dashboard, complete the payment, and upload your UTR / Transaction ID and screenshot.</div>
        </div>`
      : "";
  const paymentInstructionsHtml = isIndianAuthor
    ? `<p style="margin:0 0 8px;color:#334155;font-size:14px;line-height:1.6;">
        As an Indian author, your applicable Article Processing Charge (APC) is <strong>${escapeHtml(formattedAmount)}</strong>.
        Please sign in to your Author Dashboard and complete the payment via our official <strong>UPI Payment Workflow</strong>, then submit your Transaction / UTR Reference and payment screenshot for verification.
      </p>${upiDetailsHtml}`
    : `<p style="margin:0 0 8px;color:#334155;font-size:14px;line-height:1.6;">
        As an international author, your applicable Article Processing Charge (APC) is <strong>${escapeHtml(formattedAmount)}</strong> (${escapeHtml(currency)}).
        Please sign in to your Author Dashboard to view payment instructions, or contact the Editorial Office at
        <a href="mailto:${escapeHtml(config.contactEmail)}" style="color:#0F2942;font-weight:bold;">${escapeHtml(config.contactEmail)}</a>
        for international remittance details.
      </p>`;

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(ACCEPTANCE_EMAIL_SUBJECT)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f1f5f9;font-family:'Segoe UI',Arial,Helvetica,sans-serif;color:#1e293b;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f1f5f9;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:640px;background-color:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #cbd5e1;box-shadow:0 4px 12px rgba(15,41,66,0.06);">
          <!-- Header -->
          <tr>
            <td style="background-color:#0F2942;padding:28px 28px 24px;border-bottom:4px solid #C88A1E;">
              <p style="margin:0 0 6px;font-size:11px;letter-spacing:1.2px;text-transform:uppercase;color:#FCD34D;font-weight:bold;">Official Acceptance Notification</p>
              <h1 style="margin:0;font-size:22px;line-height:1.3;color:#ffffff;font-family:Georgia,serif;">Congratulations! Your Research Paper Has Been Accepted</h1>
              <p style="margin:6px 0 0;font-size:13px;color:#cbd5e1;">${escapeHtml(config.journalTitle)}</p>
            </td>
          </tr>

          <!-- Body -->
          <tr>
            <td style="padding:28px;">
              <p style="margin:0 0 14px;font-size:15px;line-height:1.6;">Dear <strong>${escapeHtml(data.correspondingAuthorName)}</strong>,</p>
              <p style="margin:0 0 18px;font-size:15px;line-height:1.6;color:#334155;">
                We are pleased to inform you that following peer review and editorial evaluation, your manuscript has been <strong>officially accepted for publication</strong> in <strong>${escapeHtml(config.journalTitle)}</strong>.
              </p>

              <!-- Manuscript Details Table -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;margin:0 0 20px;font-size:14px;border:1px solid #e2e8f0;border-radius:8px;">
                <tr>
                  <td style="padding:10px 14px;background-color:#f8fafc;border-bottom:1px solid #e2e8f0;font-weight:bold;color:#475569;width:36%;">Paper ID</td>
                  <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;font-weight:bold;color:#0F2942;font-family:monospace;">${escapeHtml(data.paperId)}</td>
                </tr>
                <tr>
                  <td style="padding:10px 14px;background-color:#f8fafc;border-bottom:1px solid #e2e8f0;font-weight:bold;color:#475569;">Registration ID</td>
                  <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;font-weight:bold;color:#0D7A5F;font-family:monospace;">${escapeHtml(data.registrationId)}</td>
                </tr>
                <tr>
                  <td style="padding:10px 14px;background-color:#f8fafc;border-bottom:1px solid #e2e8f0;font-weight:bold;color:#475569;">Manuscript Title</td>
                  <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#0f172a;font-weight:600;">${escapeHtml(data.title)}</td>
                </tr>
                <tr>
                  <td style="padding:10px 14px;background-color:#f8fafc;border-bottom:1px solid #e2e8f0;font-weight:bold;color:#475569;">Acceptance Date</td>
                  <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#0f172a;">${escapeHtml(acceptanceDate)}</td>
                </tr>
                <tr>
                  <td style="padding:10px 14px;background-color:#f8fafc;font-weight:bold;color:#475569;">Status</td>
                  <td style="padding:10px 14px;"><span style="display:inline-block;padding:3px 10px;border-radius:999px;background-color:#dcfce7;color:#166534;font-weight:bold;font-size:12px;">ACCEPTED</span></td>
                </tr>
              </table>

              ${
                data.remarks?.trim()
                  ? `<div style="background-color:#f8fafc;border-left:4px solid #C88A1E;padding:14px 16px;margin:0 0 22px;border-radius:0 8px 8px 0;">
                      <p style="margin:0 0 4px;font-size:12px;font-weight:bold;text-transform:uppercase;letter-spacing:0.5px;color:#92400e;">Editorial Remarks</p>
                      <p style="margin:0;font-size:14px;line-height:1.6;color:#334155;white-space:pre-line;">${escapeHtml(data.remarks.trim())}</p>
                    </div>`
                  : ""
              }

              <!-- Publication Processing Instructions -->
              <h2 style="margin:0 0 10px;font-size:16px;color:#0F2942;font-family:Georgia,serif;">Publication Processing Instructions</h2>
              <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#334155;">
                To proceed to final typesetting, DOI registration, and publication, please complete the two required post-acceptance steps below:
              </p>

              <!-- Payment Section -->
              <div style="background-color:#f0fdf4;border:1px solid #bbf7d0;border-radius:10px;padding:18px 20px;margin:0 0 18px;">
                <p style="margin:0 0 6px;font-size:12px;font-weight:bold;text-transform:uppercase;letter-spacing:0.6px;color:#0D7A5F;">Step 1: Publication Charges (APC)</p>
                <p style="margin:0 0 10px;font-size:20px;font-weight:bold;color:#0F2942;">${escapeHtml(formattedAmount)}</p>
                ${paymentInstructionsHtml}
                <div style="margin-top:14px;">
                  <a href="${escapeHtml(payUrl)}" style="display:inline-block;background-color:#0D7A5F;color:#ffffff;text-decoration:none;font-weight:bold;font-size:14px;padding:12px 24px;border-radius:8px;">
                    PAY PUBLICATION CHARGES
                  </a>
                </div>
                <p style="margin:10px 0 0;font-size:12px;color:#475569;">
                  Note: You must be signed in to your Author account to access the payment portal.
                </p>
              </div>

              <!-- Copyright Transfer Form Section -->
              <div style="background-color:#f8fafc;border:1px solid #cbd5e1;border-radius:10px;padding:18px 20px;margin:0 0 22px;">
                <p style="margin:0 0 6px;font-size:12px;font-weight:bold;text-transform:uppercase;letter-spacing:0.6px;color:#0F2942;">Step 2: Copyright Transfer Form</p>
                <ol style="margin:8px 0 14px;padding-left:18px;font-size:14px;line-height:1.65;color:#334155;">
                  <li>Download the official <a href="${escapeHtml(copyrightFormUrl)}" style="color:#0F2942;font-weight:bold;text-decoration:underline;">Copyright Transfer Form (PDF)</a> or download the pre-filled form from your Author Dashboard.</li>
                  <li>Print/sign the form with all required author signatures and dates.</li>
                  <li>Upload the signed PDF directly in the <strong>Copyright Transfer Form</strong> section of your <a href="${escapeHtml(dashboardUrl)}" style="color:#0F2942;font-weight:bold;text-decoration:underline;">Author Dashboard</a> for Editorial Office verification.</li>
                </ol>
                <a href="${escapeHtml(dashboardUrl)}" style="display:inline-block;background-color:#0F2942;color:#ffffff;text-decoration:none;font-weight:bold;font-size:13px;padding:10px 20px;border-radius:8px;">
                  Open Author Dashboard
                </a>
              </div>

              <!-- Editorial Office Contact -->
              <div style="border-top:1px solid #e2e8f0;padding-top:16px;font-size:13px;color:#475569;line-height:1.6;">
                <p style="margin:0 0 4px;font-weight:bold;color:#0F2942;">Editorial Office — ${escapeHtml(config.journalTitle)}</p>
                <p style="margin:0;">Email: <a href="mailto:${escapeHtml(config.contactEmail)}" style="color:#0F2942;">${escapeHtml(config.contactEmail)}</a> | Phone: ${escapeHtml(config.contactPhone)}</p>
                <p style="margin:2px 0 0;">Address: ${escapeHtml(config.officeAddress)}</p>
              </div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const idempotencyKey = buildIdempotencyKey(
    "paper_acceptance",
    data.correspondingAuthorEmail,
    `${data.submissionId}:${data.paperId}`
  );

  return sendSingleEmail({
    to: data.correspondingAuthorEmail,
    subject: ACCEPTANCE_EMAIL_SUBJECT,
    html,
    templateKey: "paper_acceptance",
    idempotencyKey,
    submissionId: data.submissionId,
    paperId: data.paperId,
    forceResend: data.forceResend,
  });
}

export async function sendStatusChangeEmail(
  data: StatusEmailData
): Promise<MailDispatchResult> {
  return sendSingleEmail({
    to: data.correspondingAuthorEmail,
    subject: `[${data.paperId}] Editorial Decision: ${data.newStatus} — Zeel Journal`,
    html: buildStatusEmailHtml(data),
    templateKey: "editorial_status_change",
    paperId: data.paperId,
    idempotencyKey: buildIdempotencyKey(
      "editorial_status_change",
      data.correspondingAuthorEmail,
      `${data.paperId}:${data.newStatus}:${Date.now()}`
    ),
  });
}

function paymentEmailHtml(params: {
  heading: string;
  authorName: string;
  intro: string;
  rows: [string, string][];
  outro: string;
}): string {
  const rows = params.rows
    .map(
      ([label, value]) =>
        `<tr><td style="padding:8px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:bold;">${escapeHtml(label)}</td><td style="padding:8px;border:1px solid #e2e8f0;">${escapeHtml(value)}</td></tr>`
    )
    .join("");
  return `
    <div style="font-family:Arial,sans-serif;color:#1e293b;max-width:600px;margin:0 auto;border:1px solid #cbd5e1;border-radius:8px;overflow:hidden;">
      <div style="background:#0F2942;color:#fff;padding:18px 24px;border-bottom:4px solid #C88A1E;">
        <h2 style="margin:0;font-size:18px;">${escapeHtml(params.heading)}</h2>
        <p style="margin:4px 0 0;font-size:12px;color:#e2e8f0;">ZEEL MULTIDISCIPLINARY RESEARCH JOURNAL (Zeel Journal)</p>
      </div>
      <div style="padding:22px;background:#fff;font-size:14px;">
        <p>Dear <strong>${escapeHtml(params.authorName)}</strong>,</p>
        <p>${escapeHtml(params.intro)}</p>
        <table style="width:100%;border-collapse:collapse;margin:14px 0;">${rows}</table>
        <p style="font-size:13px;color:#475569;">${params.outro}</p>
      </div>
    </div>`;
}

function authorPaymentUrl(submissionId: string): string {
  const site = getNormalizedSiteUrl();
  return `${site}/dashboard/pay/${encodeURIComponent(submissionId)}`;
}

export async function sendPaymentSubmittedEmail(params: {
  to: string;
  authorName: string;
  paperId: string;
  submissionId?: string;
  currency: string;
  amount: string;
  transactionRef: string;
  seed: string;
}): Promise<MailDispatchResult> {
  return sendSingleEmail({
    to: params.to,
    subject: `Payment Details Submitted - ${params.paperId}`,
    html: paymentEmailHtml({
      heading: "Payment Details Received",
      authorName: params.authorName,
      intro:
        "We have received your payment details and screenshot. They are pending manual verification by the Editorial Office.",
      rows: [
        ["Manuscript ID", params.paperId],
        ["Amount", `${params.currency} ${params.amount}`],
        ["Transaction reference", params.transactionRef],
      ],
      outro: "Your payment is not verified until an administrator approves it.",
    }),
    templateKey: "payment_submitted",
    submissionId: params.submissionId,
    paperId: params.paperId,
    idempotencyKey: buildIdempotencyKey("payment_submitted", params.to, params.seed),
  });
}

export async function sendPaymentVerifiedEmail(params: {
  to: string;
  authorName: string;
  paperId: string;
  submissionId?: string;
  currency: string;
  amount: string;
  transactionRef: string;
  invoiceNumber: string;
  invoicePdf: Buffer;
  seed: string;
}): Promise<MailDispatchResult> {
  const dashboardUrl = params.submissionId
    ? `${getNormalizedSiteUrl()}/dashboard/submissions/${encodeURIComponent(params.submissionId)}`
    : `${getNormalizedSiteUrl()}/dashboard`;
  return sendSingleEmail({
    to: params.to,
    subject: `Payment Verified - ${params.paperId}`,
    html: paymentEmailHtml({
      heading: "Payment Verified",
      authorName: params.authorName,
      intro: "Your Paper Processing Charge (APC) payment has been verified. The invoice is attached.",
      rows: [
        ["Manuscript ID", params.paperId],
        ["Amount", `${params.currency} ${params.amount}`],
        ["Transaction reference", params.transactionRef],
        ["Invoice number", params.invoiceNumber],
      ],
      outro: `Please ensure your signed Copyright Transfer Form is uploaded in your <a href="${escapeHtml(dashboardUrl)}">Author Dashboard</a> if you have not already done so.`,
    }),
    templateKey: "payment_verified",
    submissionId: params.submissionId,
    paperId: params.paperId,
    idempotencyKey: buildIdempotencyKey("payment_verified", params.to, params.seed),
    attachments: [{ filename: `${params.invoiceNumber}.pdf`, content: params.invoicePdf }],
  });
}

export async function sendPaymentRejectedEmail(params: {
  to: string;
  authorName: string;
  paperId: string;
  submissionId: string;
  transactionRef: string;
  reason: string;
  seed: string;
}): Promise<MailDispatchResult> {
  const url = escapeHtml(authorPaymentUrl(params.submissionId));
  return sendSingleEmail({
    to: params.to,
    subject: `Payment Verification Failed - ${params.paperId}`,
    html: paymentEmailHtml({
      heading: "Payment Verification Failed",
      authorName: params.authorName,
      intro: "We could not verify the payment details you submitted.",
      rows: [
        ["Manuscript ID", params.paperId],
        ["Submitted transaction reference", params.transactionRef],
        ["Reason", params.reason],
      ],
      outro: `To resubmit, sign in and open <a href="${url}">your payment page</a>, check the transaction ID and upload a clear screenshot. Do not pay again if the money has already been debited.`,
    }),
    templateKey: "payment_rejected",
    submissionId: params.submissionId,
    paperId: params.paperId,
    idempotencyKey: buildIdempotencyKey("payment_rejected", params.to, params.seed),
  });
}

export async function sendWelcomeEmail(params: {
  to: string;
  fullName: string;
}): Promise<MailDispatchResult> {
  const siteUrl = getNormalizedSiteUrl();
  const dashboardUrl = `${siteUrl}/dashboard`;
  const submitUrl = `${siteUrl}/submit-paper`;
  return sendSingleEmail({
    to: params.to,
    subject: "Welcome to ZEEL Multidisciplinary Research Journal",
    html: `
      <div style="font-family:Arial,sans-serif;color:#1e293b;max-width:600px;margin:0 auto;border:1px solid #cbd5e1;border-radius:8px;overflow:hidden;">
        <div style="background:#0F2942;color:#fff;padding:20px 24px;border-bottom:4px solid #C88A1E;">
          <h2 style="margin:0;font-size:19px;">Welcome to ZEEL Multidisciplinary Research Journal</h2>
        </div>
        <div style="padding:24px;background:#fff;font-size:14px;line-height:1.6;">
          <p>Dear <strong>${escapeHtml(params.fullName)}</strong>,</p>
          <p>Your Author account has been created successfully. You can now submit manuscripts, track double-blind peer review progress, submit copyright forms, and manage APC payments from your dashboard.</p>
          <p style="margin:18px 0;">
            <a href="${escapeHtml(submitUrl)}" style="display:inline-block;background:#0D7A5F;color:#fff;text-decoration:none;font-weight:bold;padding:10px 20px;border-radius:6px;margin-right:8px;">Submit a Manuscript</a>
            <a href="${escapeHtml(dashboardUrl)}" style="display:inline-block;background:#0F2942;color:#fff;text-decoration:none;font-weight:bold;padding:10px 20px;border-radius:6px;">Open Dashboard</a>
          </p>
        </div>
      </div>`,
    templateKey: "account_welcome",
    idempotencyKey: buildIdempotencyKey("account_welcome", params.to, "welcome"),
  });
}

export async function sendUnderReviewEmail(params: {
  to: string;
  authorName: string;
  paperId: string;
  registrationId: string;
  title: string;
  submissionId: string;
}): Promise<MailDispatchResult> {
  const dashboardUrl = `${getNormalizedSiteUrl()}/dashboard/submissions/${encodeURIComponent(params.submissionId)}`;
  return sendSingleEmail({
    to: params.to,
    subject: `[${params.paperId}] Manuscript Under Peer Review — Zeel Journal`,
    html: paymentEmailHtml({
      heading: "Manuscript Under Peer Review",
      authorName: params.authorName,
      intro:
        "Your manuscript has entered our double-blind peer review process. Confidential reviewer identities are protected throughout evaluation.",
      rows: [
        ["Paper ID", params.paperId],
        ["Registration ID", params.registrationId],
        ["Title", params.title],
        ["Status", "UNDER REVIEW"],
      ],
      outro: `Track progress anytime in your <a href="${escapeHtml(dashboardUrl)}">Author Dashboard</a>.`,
    }),
    templateKey: "manuscript_under_review",
    submissionId: params.submissionId,
    paperId: params.paperId,
    idempotencyKey: buildIdempotencyKey("manuscript_under_review", params.to, params.submissionId),
  });
}

export async function sendRevisionSubmittedEmail(params: {
  to: string;
  authorName: string;
  paperId: string;
  registrationId: string;
  title: string;
  submissionId: string;
  roundNumber: number;
}): Promise<MailDispatchResult> {
  const dashboardUrl = `${getNormalizedSiteUrl()}/dashboard/submissions/${encodeURIComponent(params.submissionId)}`;
  return sendSingleEmail({
    to: params.to,
    subject: `[${params.paperId}] Revised Manuscript Received (Round ${params.roundNumber}) — Zeel Journal`,
    html: paymentEmailHtml({
      heading: "Revised Manuscript Received",
      authorName: params.authorName,
      intro: `Thank you for submitting Round ${params.roundNumber} of your revised manuscript. The Editorial Office will review your updates shortly.`,
      rows: [
        ["Paper ID", params.paperId],
        ["Registration ID", params.registrationId],
        ["Title", params.title],
        ["Revision Round", `Round ${params.roundNumber}`],
      ],
      outro: `View your submission status in your <a href="${escapeHtml(dashboardUrl)}">Author Dashboard</a>.`,
    }),
    templateKey: "revision_submitted",
    submissionId: params.submissionId,
    paperId: params.paperId,
    idempotencyKey: buildIdempotencyKey(
      "revision_submitted",
      params.to,
      `${params.submissionId}:R${params.roundNumber}`
    ),
  });
}

export async function sendCopyrightSubmittedEmail(params: {
  to: string;
  authorName: string;
  paperId: string;
  submissionId: string;
  fileName: string;
  versionNumber: number;
}): Promise<MailDispatchResult> {
  const dashboardUrl = `${getNormalizedSiteUrl()}/dashboard/submissions/${encodeURIComponent(params.submissionId)}`;
  return sendSingleEmail({
    to: params.to,
    subject: `[${params.paperId}] Copyright Form Submitted — Zeel Journal`,
    html: paymentEmailHtml({
      heading: "Copyright Transfer Form Received",
      authorName: params.authorName,
      intro:
        "We have received your signed Copyright Transfer Form. It is currently pending verification by the Editorial Office.",
      rows: [
        ["Manuscript ID", params.paperId],
        ["Uploaded File", params.fileName],
        ["Version", `v${params.versionNumber}`],
      ],
      outro: `You can check verification status in your <a href="${escapeHtml(dashboardUrl)}">Author Dashboard</a>.`,
    }),
    templateKey: "copyright_submitted",
    submissionId: params.submissionId,
    paperId: params.paperId,
    idempotencyKey: buildIdempotencyKey(
      "copyright_submitted",
      params.to,
      `${params.submissionId}:v${params.versionNumber}`
    ),
  });
}

export async function sendCopyrightVerifiedEmail(params: {
  to: string;
  authorName: string;
  paperId: string;
  submissionId: string;
  documentId: string;
}): Promise<MailDispatchResult> {
  const dashboardUrl = `${getNormalizedSiteUrl()}/dashboard/submissions/${encodeURIComponent(params.submissionId)}`;
  return sendSingleEmail({
    to: params.to,
    subject: `[${params.paperId}] Copyright Form Approved — Zeel Journal`,
    html: paymentEmailHtml({
      heading: "Copyright Transfer Form Approved",
      authorName: params.authorName,
      intro:
        "Your signed Copyright Transfer Form has been verified and approved by the Editorial Office.",
      rows: [
        ["Manuscript ID", params.paperId],
        ["Status", "APPROVED"],
      ],
      outro: `View your submission progress in your <a href="${escapeHtml(dashboardUrl)}">Author Dashboard</a>.`,
    }),
    templateKey: "copyright_verified",
    submissionId: params.submissionId,
    paperId: params.paperId,
    idempotencyKey: buildIdempotencyKey("copyright_verified", params.to, params.documentId),
  });
}

export async function sendCopyrightRejectedEmail(params: {
  to: string;
  authorName: string;
  paperId: string;
  submissionId: string;
  documentId: string;
  remarks: string;
}): Promise<MailDispatchResult> {
  const dashboardUrl = `${getNormalizedSiteUrl()}/dashboard/submissions/${encodeURIComponent(params.submissionId)}`;
  return sendSingleEmail({
    to: params.to,
    subject: `[${params.paperId}] Copyright Form Correction Required — Zeel Journal`,
    html: paymentEmailHtml({
      heading: "Copyright Form Requires Correction",
      authorName: params.authorName,
      intro:
        "Your uploaded Copyright Transfer Form could not be approved. Please review the remarks below and upload a corrected PDF.",
      rows: [
        ["Manuscript ID", params.paperId],
        ["Status", "CORRECTION REQUIRED"],
        ["Remarks", params.remarks],
      ],
      outro: `Sign in and upload a corrected form in your <a href="${escapeHtml(dashboardUrl)}">Author Dashboard</a>.`,
    }),
    templateKey: "copyright_rejected",
    submissionId: params.submissionId,
    paperId: params.paperId,
    idempotencyKey: buildIdempotencyKey("copyright_rejected", params.to, params.documentId),
  });
}

export async function sendPublicationConfirmationEmail(params: {
  to: string;
  authorName: string;
  paperId: string;
  title: string;
  submissionId: string;
  articleId: string;
  doi?: string | null;
  volumeNumber?: number | null;
  issueNumber?: number | null;
  periodLabel?: string | null;
  certificateLinks?: { authorOrder: number; url: string }[];
}): Promise<MailDispatchResult> {
  const siteUrl = getNormalizedSiteUrl();
  const articleUrl = `${siteUrl}/article/${encodeURIComponent(params.paperId)}`;
  const rows: [string, string][] = [
    ["Paper ID", params.paperId],
    ["Title", params.title],
  ];
  if (params.volumeNumber && params.issueNumber) {
    rows.push([
      "Issue",
      `Vol. ${params.volumeNumber}, Issue ${params.issueNumber}${params.periodLabel ? ` (${params.periodLabel})` : ""}`,
    ]);
  }
  if (params.doi) {
    rows.push(["DOI", params.doi]);
  }
  const certHtml =
    params.certificateLinks && params.certificateLinks.length > 0
      ? `<p style="margin:12px 0 6px;font-weight:bold;">Certificates of Publication:</p><ul style="margin:0;padding-left:18px;">${params.certificateLinks
          .map(
            (c) =>
              `<li><a href="${escapeHtml(c.url)}">Download Certificate (Author ${c.authorOrder})</a></li>`
          )
          .join("")}</ul>`
      : "";
  return sendSingleEmail({
    to: params.to,
    subject: `[${params.paperId}] Your Research Paper Is Published — Zeel Journal`,
    html: paymentEmailHtml({
      heading: "Congratulations! Paper Published",
      authorName: params.authorName,
      intro:
        "Your research paper has been officially published in ZEEL Multidisciplinary Research Journal.",
      rows,
      outro: `<a href="${escapeHtml(articleUrl)}" style="display:inline-block;background:#0D7A5F;color:#fff;text-decoration:none;font-weight:bold;padding:10px 18px;border-radius:6px;">View Published Article</a> &nbsp; <a href="${escapeHtml(siteUrl)}">Visit Journal Website</a>${certHtml}`,
    }),
    templateKey: "paper_published",
    submissionId: params.submissionId,
    paperId: params.paperId,
    idempotencyKey: buildIdempotencyKey("paper_published", params.to, params.articleId),
  });
}

export async function sendGalleyProofReadyEmail(params: {
  to: string;
  authorName: string;
  paperId: string;
  title: string;
  submissionId: string;
}): Promise<MailDispatchResult> {
  const dashboardUrl = `${getNormalizedSiteUrl()}/dashboard/submissions/${encodeURIComponent(params.submissionId)}`;
  return sendSingleEmail({
    to: params.to,
    subject: `[${params.paperId}] Galley Proof Ready for Approval — Zeel Journal`,
    html: paymentEmailHtml({
      heading: "Galley Proof Ready for Approval",
      authorName: params.authorName,
      intro:
        "The typeset Galley Proof for your accepted manuscript is now ready for your final review before publication.",
      rows: [
        ["Paper ID", params.paperId],
        ["Manuscript Title", params.title],
        ["Action Required", "Review & Approve Galley Proof"],
      ],
      outro: `Please sign in to your <a href="${escapeHtml(dashboardUrl)}" style="color:#0F2942;font-weight:bold;">Author Dashboard</a> to review, approve, or request corrections to the Galley Proof.`,
    }),
    templateKey: "galley_proof_ready",
    submissionId: params.submissionId,
    paperId: params.paperId,
    idempotencyKey: `galley-proof-${params.submissionId}-${Date.now()}`,
  });
}

export async function sendReviewerInvitationEmail(params: {
  to: string;
  dueDate: string;
  loginUrl: string;
  password: string | null;
  assignmentId: string;
  submissionId: string;
}): Promise<MailDispatchResult> {
  const rows: [string, string][] = [
    ["Review Due Date", params.dueDate],
    ["Login Email", params.to],
    [
      "Password",
      params.password
        ? `${params.password} (replaces any earlier password)`
        : "Use your existing password",
    ],
  ];
  return sendSingleEmail({
    to: params.to,
    subject: "Peer Review Invitation — ZEEL Multidisciplinary Research Journal",
    html: paymentEmailHtml({
      heading: "Double-Blind Peer Review Invitation",
      authorName: "Reviewer",
      intro:
        "You have been invited by the Editorial Office to conduct a double-blind peer review for a submitted manuscript.",
      rows,
      outro: `<a href="${escapeHtml(params.loginUrl)}" style="display:inline-block;background:#0F2942;color:#fff;text-decoration:none;font-weight:bold;padding:10px 18px;border-radius:6px;">Log In to Accept or Decline</a><br/><span style="font-size:12px;color:#64748b;">Portal URL: ${escapeHtml(params.loginUrl)}</span>`,
    }),
    templateKey: "reviewer_invitation",
    submissionId: params.submissionId,
    idempotencyKey: `review-invite-${params.assignmentId}-${Date.now()}`,
  });
}

/** Emails the corresponding author about their paper. A mail failure never breaks the admin action. */
export async function notifyAuthor(submissionId: string, event: string, message: string) {
  try {
    const sub = await prisma.submission.findUnique({
      where: { id: submissionId },
      select: {
        paperId: true,
        title: true,
        authors: { where: { isCorresponding: true }, take: 1 },
      },
    });
    const corr = sub?.authors[0];
    if (!sub || !corr?.email) return;
    const dashboardUrl = `${getNormalizedSiteUrl()}/dashboard/submissions/${encodeURIComponent(submissionId)}`;
    await sendSingleEmail({
      to: corr.email,
      subject: `[${sub.paperId}] ${event} — Zeel Journal`,
      html: paymentEmailHtml({
        heading: event,
        authorName: corr.fullName || "Author",
        intro: message,
        rows: [
          ["Paper ID", sub.paperId],
          ["Manuscript Title", sub.title],
        ],
        outro: `View full details in your <a href="${escapeHtml(dashboardUrl)}" style="color:#0F2942;font-weight:bold;">Author Dashboard</a>.`,
      }),
      templateKey: "author_update",
      submissionId,
      paperId: sub.paperId,
      idempotencyKey: `author-${submissionId}-${Date.now()}`,
    });
  } catch (error) {
    console.error("Author email failed:", error);
  }
}
