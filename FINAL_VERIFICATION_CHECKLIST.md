# ZEEL Journal — Final Verification Checklist

## Completed Functionality
- [x] Complete codebase audit and removal of dead duplicate directories (`src/components`, `src/lib`) and dev scripts (`s3-test.mjs`, `test-mail.mjs`, `tsconfig.tsbuildinfo`, `AUDIT_PHASE_0.md`)
- [x] Complete removal of active Razorpay configuration and keys while preserving historical DB column mappings
- [x] Manual UPI payment workflow (QR code, UPI ID, payee name, UTR validation, screenshot upload, duplicate prevention)
- [x] Admin UPI payment verification (`/admin/finance`) with screenshot viewer, approve/reject/resubmit, PDF invoice generation, and audit logs
- [x] Complete 12-event email automation (Welcome, Submission, Under Review, Reviewer Invite, Revision Required, Revision Submitted, Acceptance with Copyright & UPI details, Copyright Submitted/Verified/Rejected, Payment Submitted/Verified/Rejected, Final Publication, Rejection)
- [x] Plain-text + HTML email formatting, transient retry handling, and `EmailLog` tracking with Admin resend support
- [x] In-app notifications (`InAppNotification`) for payment, revision, copyright, and publication events
- [x] Author Dashboard KPI summary strip, Copyright status column, and per-submission timeline
- [x] Security hardening: fail-closed production secrets, `better-auth` URL protocol normalization, `env-guard` SMTP/Resend support, double-blind DOCX metadata stripping

## Tested & Verified
- [x] `npx prisma validate --schema=database/schema.prisma` — **PASSED**
- [x] `npm run typecheck` (`tsc --noEmit`) — **PASSED**
- [x] `npm run lint` (`next lint`) — **PASSED** (0 warnings/errors)
- [x] `npm run build:web` (`APP_MODE=public`) — **PASSED**
- [x] `npm run build:admin` (`APP_MODE=admin`) — **PASSED**
- [x] Unit & offline verification (`scripts/verify-app.ts`):
  - [x] Production fail-closed secret validation
  - [x] RBAC 7-role x 17-permission matrix
  - [x] R2/S3 signed URL & fail-closed storage guard
  - [x] Mailer fail-safe when unconfigured
  - [x] UPI fee calculation, URI encoding, proof image magic-byte validation, CSV escaping
  - [x] Double-blind DOCX metadata stripping & PII redaction
  - [x] Invoice & Certificate PDF generation
  - [x] Multilingual CMS & Academic exports (Crossref XML, JATS, RIS, Zenodo)

## Requires External Credentials / Live Environment for End-to-End Verification
- [ ] Live PostgreSQL (`DATABASE_URL`, `DIRECT_URL`) — offline sandbox had no network access to Neon PostgreSQL
- [ ] Live S3/Supabase/R2 bucket uploads (`S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, buckets)
- [ ] Live Email delivery (`RESEND_API_KEY` or `GMAIL_USER` + `GMAIL_APP_PASSWORD`)
- [ ] Live `UPI_ID` and `UPI_PAYEE_NAME` configured in `.env` or **Admin → Settings**
- [ ] Full 22-step E2E browser walkthrough against deployed `public` and `admin` domains
