# Bhagwati Clinic — Clinical Management & DPDP-Hardened Platform

Clinical practice management platform for **Bhagwati Clinic** — uniting patient records, OPD scheduling, 1-step consultations, prescriptions, laboratory management, pharmacy inventory, billing, and Indian healthcare/DPDP privacy governance in one security-hardened workspace.

> Complete system architecture, security, database, legal/DPDP, testing, and runbook documentation lives in [`docs/BHAGWATI_CLINIC_MASTER_DOCUMENTATION.md`](./docs/BHAGWATI_CLINIC_MASTER_DOCUMENTATION.md).

---

## Core Features

- **Role-Based Access Control (8 Roles):** `SUPER_ADMIN`, `CLINIC_ADMIN`, `DOCTOR`, `RECEPTIONIST`, `ACCOUNTANT`, `LAB_TECHNICIAN`, `PHARMACIST`, and strict rejection of `PATIENT` accounts from staff routes/actions (`lib/permissions.ts`).
- **Multi-Factor Authentication (`AAL2` TOTP):** Mandatory TOTP enrollment (`/mfa-enroll`) and `AAL2` step-up enforcement for `SUPER_ADMIN`, `CLINIC_ADMIN`, and `DOCTOR` in production (`lib/mfa-policy.ts`, `lib/auth.ts`, `lib/supabase/middleware.ts`).
- **Patients & Soft Archival:** Patient registration with unbundled non-prechecked consent capture, Zod-validated updates, treatment/vitals timeline, clinical amendments, and compliant soft-archival (`isArchived = true` excluded from active clinical feeds).
- **Appointments & OPD Queue:** Day/week/month schedule, serializable slot-conflict checks, live waiting tokens, rescheduling, and guarded `Delete` (`deleteAppointment` blocks deletion of completed or clinically linked visits).
- **1-Step Consultations & Prescriptions:** Combined clinical notes, multi-remedy prescriptions, lab test ordering, follow-up scheduling, auto-invoicing, A4 `PrescriptionPaper` PDF/print export, and doctor/admin-only guarded `Delete` (`deletePrescription`).
- **Laboratory & Private Medical Reports:** Test catalog (`LabOrder` `ON DELETE RESTRICT`), lab worklist, and encrypted private `reports` bucket (`10 MB`, magic-byte + MIME inspection, UUID keys, `300s` signed URLs).
- **Pharmacy Inventory & Billing:** Batch/expiry tracking (blocks dispensing expired batches), atomic `StockTransaction` delta ledger, serializable `recordPayment`, refunds, and immutable append-only PostgreSQL triggers on `AuditLog`, `Payment`, and `StockTransaction`.
- **Privacy, DPDP Act 2023 & Public Policy:** Internal `/privacy` governance portal (versioned `PrivacyNotice`, unbundled `ConsentRecord`, `PatientRightsRequest`, 9 `RetentionPolicy` categories), public `/privacy-policy` webpage, and consent-gated WhatsApp integration (`lib/whatsapp/consent.ts`).
- **Regulated Scope Gating:** Video teleconsultation, AI clinical assistance, and online payment gateway processing remain disabled (`false`) in v1 (`lib/feature-flags.ts`).

---

## Tech Stack

- **Framework:** Next.js `16.5.1` (App Router, Turbopack, Server Actions, Proxy/Middleware)
- **UI & Visualization:** React `19.1`, TypeScript `5.7`, Tailwind CSS `3.4`, Recharts, Zustand
- **Database & ORM:** Supabase PostgreSQL + Prisma `6.19.3` (22 baseline models + 5 compliance tables, PostgreSQL RLS isolated in `internal_rls` schema across all 28 `public` tables)
- **Validation & Security:** Zod `4.6.7`, Supabase Auth SSR (`@supabase/ssr`), per-request cryptographic CSP `script-src` nonces (`lib/csp.ts`), and Upstash Redis atomic Lua sliding-window rate limiting (`lib/rate-limit.ts`)
- **PDF Exports:** Dynamic `pdfmake` + `html2canvas` (`lib/pdf.ts`) with sanitized clinic metadata (`lib/pdf-metadata.ts`)

---

## Local Setup

> **Security Note:** Never commit `.env`, `.env.staging`, database dumps (`.dump`), keys, or `AGENTS.md`. `.gitignore` excludes all `.env.*` files except `.env.example` and `.env.staging.example`.

```bash
npm install
cp .env.example .env   # Populate your non-production/target Supabase + Upstash credentials
npx prisma generate
npx prisma migrate deploy
npm run dev
```

Open `http://localhost:3000` (unauthenticated requests redirect to `/login`; `/privacy-policy` is publicly readable).

### Verification Commands

```bash
npx prisma validate
npm run typecheck
npx tsx --test tests/*.test.ts
npm run build
```

---

## Environment Variables

| Variable | Required | Description |
|---|---|---|
| `DATABASE_URL` | Yes | PostgreSQL transaction pooler connection URL |
| `DIRECT_URL` | Yes | PostgreSQL session/direct connection URL (used by Prisma migrations) |
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Yes | Supabase public anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | Supabase privileged service-role key (server-side Storage/admin only) |
| `UPSTASH_REDIS_REST_URL` | Yes | Upstash Redis REST endpoint for distributed rate limiting |
| `UPSTASH_REDIS_REST_TOKEN` | Yes | Upstash Redis REST token |
| `RATE_LIMIT_KEY_PREFIX` | Yes | Environment key namespace (`prod` in production, `stg` in staging) |
| `REQUIRE_PRIVILEGED_MFA` | Recommended | Enforces TOTP `AAL2` for Admin/Doctor roles (`true` by default in `NODE_ENV=production`) |
| `COMPLIANCE_DB_MIGRATED` | Gate Flag | Set `"false"` until initial deployment + `/mfa-enroll` pass, then set `"true"` and redeploy |
| `WHATSAPP_ACCESS_TOKEN` | Optional | Meta Cloud API token (leave empty when outbound WhatsApp is inactive) |
| `WHATSAPP_PHONE_NUMBER_ID` | Optional | Meta Cloud API Phone Number ID |
| `SMS_PROVIDER_API_KEY` | Optional | Optional SMS gateway key |

---

## Compliance, Deployment & Runbooks

- Master System Reference: [`docs/BHAGWATI_CLINIC_MASTER_DOCUMENTATION.md`](./docs/BHAGWATI_CLINIC_MASTER_DOCUMENTATION.md)
- Production Runbook & Checklist: [`docs/compliance/production-deployment-runbook.md`](./docs/compliance/production-deployment-runbook.md), [`docs/compliance/production-launch-checklist.md`](./docs/compliance/production-launch-checklist.md)
- Testing Summary & Strategy: [`docs/testing/final-testing-report.md`](./docs/testing/final-testing-report.md), [`docs/testing/testing-strategy.md`](./docs/testing/testing-strategy.md)
- Legal & Dependency Plans: [`docs/compliance/legal-review-open-items.md`](./docs/compliance/legal-review-open-items.md), [`docs/compliance/dependency-upgrade-plan.md`](./docs/compliance/dependency-upgrade-plan.md)

---

## License

Private — Bhagwati Clinic internal use only.
