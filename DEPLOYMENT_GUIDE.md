# ZEEL Multidisciplinary Research Journal — Production Deployment Guide

## 1. Architecture Overview

This codebase runs as **one repository, two independently deployed Next.js services** using `APP_MODE`:

- **Public & Author Portal (`APP_MODE="public"`)**: `https://your-domain.com` (build dir `.next-web`, default port `3000`, Dockerfile: `Dockerfile.web`)
- **Admin & Editorial Portal (`APP_MODE="admin"`)**: `https://admin.your-domain.com` (build dir `.next-admin`, default port `3001`, Dockerfile: `Dockerfile.admin`)

Both services share the same PostgreSQL database and S3-compatible object storage (Supabase Storage or Cloudflare R2). Middleware enforces strict host and route isolation between the two modes.

---

## 2. Required Software

- **Node.js**: `20.x` LTS or `22.x` LTS
- **npm**: `10.x+`
- **PostgreSQL**: `15+` (e.g., Neon PostgreSQL, Supabase Postgres, or managed RDS)
- **S3-Compatible Object Storage**: Supabase Storage (S3-compatible) or Cloudflare R2 (private bucket for manuscripts, payment screenshots, copyright forms, invoices; public bucket for published article PDFs)
- **Email Provider**: Resend API (`RESEND_API_KEY`) and/or Gmail SMTP (`GMAIL_USER` + `GMAIL_APP_PASSWORD`)

---

## 3. Installation Commands

```bash
npm ci
npm run db:generate
```

---

## 4. Environment Variables

Copy `.env.example` to `.env` (or configure directly in your hosting platform's secret manager). **Never commit `.env` or `.env.local` to version control.**

### Core & Mode Isolation
| Variable | Description | Example |
|---|---|---|
| `APP_MODE` | Service mode (`public` or `admin`) | `public` |
| `NEXT_PUBLIC_SITE_URL` | Public journal URL (with `https://`) | `https://zeeljournal.org` |
| `ADMIN_APP_URL` | Admin portal URL (with `https://`) | `https://admin.zeeljournal.org` |
| `BETTER_AUTH_URL` | Base URL for Better Auth (auto-falls back to mode URL if blank) | `https://zeeljournal.org` |

### Secrets (32+ random characters each; fail-closed in production)
| Variable | Description |
|---|---|
| `BETTER_AUTH_SECRET` | Random 32+ char secret for Better Auth sessions |
| `JWT_SECRET` | Random 32+ char shared fallback JWT secret |
| `ADMIN_JWT_SECRET` | Random 32+ char secret for admin JWTs |
| `USER_JWT_SECRET` | Random 32+ char secret for author JWTs |
| `CAPTCHA_SECRET` | Random 32+ char HMAC secret for submission CAPTCHA |

### Database (PostgreSQL)
| Variable | Description |
|---|---|
| `DATABASE_URL` | Pooled PostgreSQL connection string (`?sslmode=require`) |
| `DIRECT_URL` | Direct (non-pooled) PostgreSQL connection string for Prisma migrations |

### Object Storage (Supabase S3 or Cloudflare R2)
Configure either Supabase S3 (`SUPABASE_URL`, `S3_ENDPOINT`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `SUPABASE_PRIVATE_BUCKET`, `SUPABASE_PUBLIC_BUCKET`) or Cloudflare R2 (`R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_PRIVATE_BUCKET`, `R2_PUBLIC_BUCKET`).

### Manual UPI Configuration
| Variable | Description |
|---|---|
| `UPI_ID` | Journal UPI ID (can also be overridden in **Admin → Settings**) |
| `UPI_PAYEE_NAME` | Official payee name shown on UPI QR (default: `Eagle Leap Publication`) |

### Email Configuration
Configure **at least one** transport (or both for automatic fallback):
- **Resend**: `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `MAIL_FROM`, `EDITOR_EMAIL`
- **Gmail SMTP**: `GMAIL_USER`, `GMAIL_APP_PASSWORD`, `GMAIL_FROM_NAME`

---

## 5. Database Setup & Migrations

1. Ensure `DATABASE_URL` and `DIRECT_URL` point to your production PostgreSQL instance.
2. Apply all Prisma migrations safely (non-destructive):
   ```bash
   npx prisma migrate deploy --schema=database/schema.prisma
   ```
3. (Initial setup only) Seed baseline journal data, indexing partners, and admin account:
   ```bash
   npm run db:seed
   npm run db:indexing
   ```
   > **Important:** Immediately change the seeded default admin password after first login or via **Admin → Users**.

---

## 6. Production Build & Startup

### Option A: Separate Node.js Services
**Public Service (`APP_MODE=public`):**
```bash
npm run build:web
npm run start:web
```
**Admin Service (`APP_MODE=admin`):**
```bash
npm run build:admin
npm run start:admin
```

### Option B: Docker / `docker-compose.prod.yml`
Use `Dockerfile.web` for the public service and `Dockerfile.admin` for the admin service, or deploy with `docker-compose.prod.yml` behind a TLS-terminating reverse proxy (Nginx, Caddy, Cloudflare, or Railway/Render).

---

## 7. Domain, HTTPS & Security Headers

- Terminate TLS/HTTPS at your reverse proxy or hosting provider; `next.config.ts` sets `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, and strict mode-specific `Content-Security-Policy` headers.
- Point `zeeljournal.org` (and `www`) to the `public` service (`port 3000`).
- Point `admin.zeeljournal.org` to the `admin` service (`port 3001`).

---

## 8. Post-Deployment Verification

1. Check `/api/health` on the public service — verify `db` and `storage` report `ok`.
2. Run mode isolation verification:
   ```bash
   WEB_URL=https://zeeljournal.org ADMIN_URL=https://admin.zeeljournal.org npm run verify:modes
   ```
3. Sign in to **Admin → Settings** and confirm `upi_id` and `upi_payee_name` are set.
4. Test the complete author lifecycle: Register → Submit Paper → Assign Reviewer → Submit Review → Accept Paper → Verify Acceptance Email (with Copyright & UPI links) → Upload Copyright Form → Submit UPI Payment & Screenshot → Admin Verify Payment & Copyright → Publish Paper.
