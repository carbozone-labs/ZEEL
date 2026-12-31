# ZEEL Journal — Production Readiness Report

## 1. Initial Issues Identified During Audit
1. **Duplicate legacy codebases**: Unused `src/components/` and `src/lib/` directories existed alongside the active `src/frontend/` and `src/backend/` architecture, plus a broken relative import in `database/change-admin.ts`.
2. **Dev/debug artifacts & secrets**: Root-level `s3-test.mjs`, `test-mail.mjs`, `tsconfig.tsbuildinfo`, `AUDIT_PHASE_0.md`, and `.env` / `.env.local` containing live/test credentials and `RAZORPAY_*` keys.
3. **Remaining Razorpay references**: `.env` still contained `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET`.
4. **Email automation gaps & reliability**:
   - Missing welcome email on author registration (`POST /api/user/register`).
   - Missing revision submission confirmation email (`POST /api/user/submissions/[id]/revise`).
   - Missing copyright upload confirmation email (`POST /api/user/submissions/[id]/copyright`).
   - Missing dedicated "Under Review" and "Publication Confirmation" HTML templates (previously used generic `notifyAuthor` fragments).
   - Acceptance email lacked Acceptance Date and inline UPI ID/Payee Name details.
   - `sendSingleEmail()` lacked plain-text (`text`) email generation and transient retry handling.
   - Hardcoded fallback email (`sanketrl1008@gmail.com`) and domain (`bjddjournal.org`) in `mailer.ts`.
5. **Payment & dashboard notification gaps**:
   - Manual UPI payment submission, verification, and rejection did not emit in-app dashboard notifications (`InAppNotification`).
   - Author dashboard (`/dashboard`) lacked summary KPI cards and a Copyright Status column.
6. **Configuration & resilience**:
   - `better-auth.ts` crashed with `ERR_INVALID_URL` if `BETTER_AUTH_URL` / `NEXT_PUBLIC_SITE_URL` / `ADMIN_APP_URL` lacked an `https://` scheme.
   - `env-guard.ts` required `RESEND_API_KEY` even when Gmail SMTP (`GMAIL_USER` + `GMAIL_APP_PASSWORD`) was configured.

---

## 2. Files & Dependencies Cleaned
- **Removed directories**: `src/components/`, `src/lib/` (verified 0 imports from `src/app/`, `src/frontend/`, `src/backend/`, `scripts/`).
- **Removed files**: `s3-test.mjs`, `test-mail.mjs`, `tsconfig.tsbuildinfo`, `AUDIT_PHASE_0.md`.
- **Updated**: `database/change-admin.ts` to import `prisma` from `../src/backend/utils/prisma`.
- **Excluded from final ZIP**: `node_modules/`, `.next/`, `.next-web/`, `.next-admin/`, `.env`, `.env.local`, `.git/`.
- **Dependencies**: All `package.json` dependencies are actively used (`@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner`, `@pdf-lib/fontkit`, `@prisma/client`, `bcryptjs`, `better-auth`, `jose`, `jszip`, `lucide-react`, `next`, `nodemailer`, `pdf-lib`, `qrcode`, `react`, `react-dom`, `resend`, `zod`).

---

## 3. Razorpay Removal Verification
- Removed `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` from `.env` and ensured `.env.example` has zero Razorpay variables.
- Verified zero Razorpay SDKs, checkout scripts, API routes, webhook handlers, or UI components exist in `src/`.
- Preserved historical database column mappings (`legacyGatewayOrderId`, `legacyGatewayPaymentId`, `LegacyPaymentWebhookEvent`, `LEGACY_ONLINE`) in `database/schema.prisma` so existing production rows remain intact without destructive migrations.

---

## 4. UPI Payment & Verification System
- **Author Payment Portal** (`/dashboard/pay/[submissionId]` + `AuthorPaymentClient.tsx`): Displays configured UPI ID, Payee Name, dynamically generated QR code (`qrcode`), exact APC amount, UTR/Transaction ID input, payment date/time, UPI app selector, screenshot upload (PNG/JPEG <= 5 MB), and declaration.
- **Backend Validation & Security** (`POST /api/user/payments/submit-utr`, `src/backend/services/payments.ts`): Enforces `ACCEPTED` status, INR currency, magic-byte image verification, duplicate UTR prevention (`activeTransactionRef` unique constraint + transactional `updateMany`), and audit logging. Payments always start as `PENDING` (awaiting manual admin verification).
- **Admin Verification** (`/admin/finance`, `POST /api/admin/finance`, `GET /api/admin/finance/screenshot/[paymentId]`): Streams payment screenshots securely to authorized `FINANCE_MANAGE` staff, supports Approve (generates sequential PDF invoice & emails it), Reject with mandatory remarks (allows author resubmission), and records `SubmissionPaymentAttempt` history + `AuditLog`.
- **In-App Notifications**: Added author & finance staff `InAppNotification` triggers on payment submission, verification, and rejection.

---

## 5. Email Automation & Reliability (`src/backend/services/mailer.ts`)
- Added **plain-text (`text`)** generation (`htmlToPlainText`) for all emails across both Nodemailer (Gmail SMTP) and Resend.
- Added **3-attempt transient retry** (`withTransientRetry`) with backoff before logging `FAILED`.
- Added/wired all lifecycle templates:
  1. `sendWelcomeEmail` (`POST /api/user/register`)
  2. `sendSubmissionEmails` (updated with Submission Date & Dashboard link)
  3. `sendUnderReviewEmail` (`POST /api/admin/submissions/[id]/screening`, `POST /api/admin/submissions/[id]/assign`)
  4. `sendStatusChangeEmail` (Revision Required with instructions + dashboard link; Rejection with remarks)
  5. `sendRevisionSubmittedEmail` (`POST /api/user/submissions/[id]/revise`)
  6. `sendAcceptanceEmail` (includes Acceptance Date, APC amount, inline UPI ID & Payee Name when configured, payment link, and Copyright Form download + dashboard links)
  7. `sendCopyrightSubmittedEmail` (`POST /api/user/submissions/[id]/copyright`)
  8. `sendCopyrightVerifiedEmail` & `sendCopyrightRejectedEmail` (`PATCH /api/admin/submissions/[id]/copyright`)
  9. `sendPaymentSubmittedEmail`, `sendPaymentVerifiedEmail`, `sendPaymentRejectedEmail`
  10. `sendPublicationConfirmationEmail` (`POST /api/admin/submissions/[id]/publish` — includes DOI, Volume/Issue, article link, and certificate download links)

---

## 6. Copyright & Dashboard Improvements
- **Author Dashboard** (`/dashboard`): Added 8 summary KPI cards (Total, Under Review, Revision Req., Accepted, Rejected, Published, Pending Pay, Verified Pay) and a dedicated **Copyright** status column alongside quick links to Payment and Copyright & Timeline.
- **Copyright Workflow**: Authors can download pre-filled Copyright Transfer Form PDFs, upload signed PDFs (versioned in `CopyrightDocument`), and view status/remarks; Admins can download, verify, or reject with remarks.

---

## 7. Security & Deployment Hardening
- `src/backend/auth/better-auth.ts`: Added `normalizeUrlProtocol()` so hostnames without `https://` do not crash `better-auth`.
- `src/backend/utils/env-guard.ts`: Updated production readiness check to accept either `RESEND_API_KEY` or `GMAIL_USER` + `GMAIL_APP_PASSWORD`.
- `next.config.ts` & `src/middleware.ts`: Strict `APP_MODE` (`public` vs `admin`) isolation, CSP, HSTS, `X-Frame-Options`, same-origin CSRF check, and fail-closed 32+ char secrets in production.

---

## 8. Build & Verification Results
- `npx prisma validate --schema=database/schema.prisma`: **PASS**
- `npm run typecheck` (`tsc --noEmit`): **PASS** (0 errors)
- `npm run lint` (`next lint`): **PASS** (0 warnings, 0 errors)
- `npm run build:web` (`APP_MODE=public`): **PASS**
- `npm run build:admin` (`APP_MODE=admin`): **PASS**
- `npx tsx scripts/verify-app.ts`: All unit tests **PASS** (secret validation, RBAC matrix, R2 storage adapter, Resend/SMTP fail-safe, UPI fees/URI/proof validation, double-blind DOCX stripping, invoice & certificate PDFs, CMS i18n, academic exports, prod env guard). Live DB/email/storage integration requires production credentials and network access (Neon DB was unreachable from the offline sandbox).
