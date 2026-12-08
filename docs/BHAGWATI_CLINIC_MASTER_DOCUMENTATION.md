# Bhagwati Clinic — Complete Application Master Documentation

> **Document Scope:** Single-source technical, architectural, functional, security, database, privacy, legal compliance, testing, and deployment reference for **Bhagwati Clinic** (`bhagwati-clinic v1.0.0`).  
> **Repository Branch:** `chore/major-dependency-upgrades` (branched from verified compliance baseline `feat/compliance-privacy-security` `c3e10a3` / tag `baseline-pre-major-upgrades`; `main` & `origin/main` remain at `86d0dcb` until explicit merge/push approval).  
> **Environments:** Production Supabase `mtfoprotmjalnufevkkq` | Staging Supabase `gcriclqpeouwhognduyy` | Shared Upstash Redis `handy-fawn-249721.upstash.io` (`prod` vs `stg` prefixes).  
> **Compliance Gate Flag:** `COMPLIANCE_DB_MIGRATED` remains disabled (`false`/unset) until app code is deployed and privileged staff complete `/mfa-enroll`.

---

## 1. Executive Summary & Readiness State

| Dimension | Current State | Key Notes |
|---|---|---|
| **Application Stack** | **READY (`PASS`)** | Next.js `16.5.1` (Turbopack), React `19.1.0`, TypeScript `5.7.0`, Prisma `6.19.3`, Zod `4.6.7`, Tailwind CSS `3.4.17`. |
| **Production Database (`mtfoprotmjalnufevkkq`)** | **MIGRATED & VERIFIED (`PASS`)** | All 4 migrations (`0000`–`0003`) applied; `28/28` `public` tables have RLS enabled (`27` app tables + `_prisma_migrations`); `61` policies bound to `internal_rls.*`; `0` `anon` table/RPC access; `3` append-only triggers; `reports` private & `public-assets` hardened; `0` Supabase Advisor `ERROR`s or DB function `WARN`s. |
| **Security & Privacy Engineering** | **BUILT & TESTED (`PASS`)** | Strict RBAC (`8` roles, `40+` permissions), `AAL2` TOTP MFA enforcement (`/mfa-enroll`), dynamic CSP `script-src` nonces without `'unsafe-inline'`, atomic Upstash Redis Lua sliding-window rate limiting, magic-byte upload checks, DPDP `/privacy` & public `/privacy-policy` pages, guarded delete actions for uncompleted appointments & prescriptions. |
| **Remaining Blockers Before Live Patients** | **4 OPEN BLOCKERS** | (1) App code on `chore/major-dependency-upgrades` not yet merged/pushed/deployed to hosting; (2) `COMPLIANCE_DB_MIGRATED="true"` pending initial deploy + `/mfa-enroll` + live E2E tests; (3) Supabase Auth **Leaked Password Protection** dashboard toggle (`WARN`) + backup/PITR plan confirmation; (4) Clinic owner & Indian lawyer/CA sign-offs (`/settings` Reg No./GSTIN/Grievance Officer, `/privacy` notice + 9 retention durations, demo-row `"HomeoCare Pro"` decision, and 10 open legal items). *(Plus `4` deferred Prisma CLI `npm audit` High advisories).* |

---

## 2. System Architecture & Technology Stack

### 2.1 Core Stack & Packages (`package.json`)
- **Framework:** `next@^16.5.1` (App Router, Turbopack, Server Components, Server Actions up to `25mb` `bodySizeLimit` in `next.config.mjs`)
- **UI & Visualization:** `react@^19.1.0`, `react-dom@^19.1.0`, `tailwindcss@^3.4.17`, `lucide-react@^0.468.0`, `recharts@^2.15.0`, `zustand@^5.0.0`
- **Validation & Data:** `zod@^4.6.7` (`lib/validation.ts`), `prisma@^6.19.3` & `@prisma/client@^6.19.3` (`lib/prisma.ts`)
- **Auth & Storage:** `@supabase/supabase-js@^2.49.0`, `@supabase/ssr@^0.6.1`
- **PDF & Document Export:** `pdfmake@^0.2.18` (`@types/pdfmake@^0.3.3`) + `html2canvas@^1.4.1` (dynamically imported in `lib/pdf.ts`)
- **Rate Limiting:** Upstash Redis REST API via atomic Lua `EVAL` (`lib/rate-limit.ts`)

### 2.2 Request Flow & Edge Boundary
- **Zero REST API Surface (`app/api/**`):** All mutations and privileged data reads run through Next.js **Server Actions** (`21` modules under `app/actions/`) with cookie-backed Supabase SSR auth (`lib/auth.ts`).
- **Middleware (`middleware.ts` -> `lib/supabase/middleware.ts`):**
  1. Generates a unique Edge-compatible 16-byte random CSP nonce (`lib/csp.ts`) on every matched request and forwards `x-nonce` + dynamic `Content-Security-Policy` headers (`app/layout.tsx` reads `await headers()` with `dynamic = "force-dynamic"`).
  2. Refreshes Supabase Auth session cookies.
  3. Allows unauthenticated access strictly to `/login`, `/auth/*`, and `/privacy-policy` (`lib/public-routes.ts`).
  4. Enforces `AAL2` TOTP MFA step-up on all other routes when enrolled (`isMfaStepUpRequired`, redirecting `aal1 -> /login?mfa=required`) and fails closed on assurance errors.

---

## 3. Application Routes, Features & Modules

### 3.1 App Router Pages (`22` Built Routes)

| Route | Access Roles | Primary Capabilities |
|---|---|---|
| `/login` | Public | Email/password login, TOTP MFA step-up challenge (`?mfa=required`), password reset request, link to `/privacy-policy`. |
| `/privacy-policy` | Public | Written DPDP Act 2023 & IT (SPDI) Rules Patient Privacy Policy + Designated Grievance Officer box (displays active published `PrivacyNotice` when `COMPLIANCE_DB_MIGRATED="true"`, or clean `DRAFT` notice without leaking patient/staff data). |
| `/mfa-enroll` | Privileged Staff (`aal1`, no factor yet) | Mandatory TOTP QR/secret enrollment & verification (`aal1 -> aal2`) for `SUPER_ADMIN`, `CLINIC_ADMIN`, `DOCTOR`. |
| `/` | Authenticated Staff | Clinical & financial overview metrics, today's schedule queue, low-stock/expiry alerts, Recharts revenue & visit visualizations. |
| `/patients`, `/patients/[id]` | Admin, Doctor, Receptionist, Lab, Accountant | Patient registration (unbundled un-checked consents), Zod-validated edits, soft archiving (`isArchived`), treatment timeline, vitals tracking, prescription/billing links, clinical amendments. |
| `/appointments` | Admin, Doctor, Receptionist | Day/Week/Month doctor schedule, live OPD waiting token queue, serializable slot-conflict check, booking, status transitions, rescheduling, and **guarded Delete** (`deleteAppointment`). |
| `/treatments` | Admin, Doctor | 1-step consultation workflow combining symptoms, diagnosis, vitals, prescription, lab orders, follow-ups, and invoice creation. |
| `/prescriptions` | Admin, Doctor, Receptionist, Pharmacist | Interactive prescription generator, live A4 `PrescriptionPaper` preview, print, client PDF export, history search, and **guarded Delete** (`deletePrescription` for `SUPER_ADMIN`/`CLINIC_ADMIN`/`DOCTOR`). |
| `/lab-master`, `/lab-dashboard` | Admin, Doctor, Lab Tech, Receptionist (read) | Diagnostic test catalog (`deleteLabTest` deactivates when orders exist), lab order queue, status updates, and diagnostic report upload (`reports` bucket). |
| `/reports` | Admin, Doctor, Receptionist, Lab Tech | Private patient medical document upload & download via short-lived (`300s`) signed URLs after DB clinic/patient verification. |
| `/inventory` | Admin, Doctor (read), Pharmacist | Remedy batch stock catalog, expiry blocking on dispense, prescription dispensing, and atomic `StockTransaction` delta ledger. |
| `/billing` | Admin, Doctor, Receptionist, Accountant | Itemized invoice generation, serializable `recordPayment` (`CASH`, `UPI`, `CARD`, `NETBANKING` ref only), `refundInvoice`, and payment-free draft invoice deletion. |
| `/follow-ups` | Admin, Doctor, Receptionist, Accountant | Upcoming, due, overdue, completed, and cancelled patient follow-up management. |
| `/analytics` | Admin, Doctor, Receptionist, Accountant | Revenue, visit trends, and operational metrics (excluding `REFUNDED` invoices). |
| `/whatsapp` | Admin, Doctor, Receptionist | Communication center & templates; outbound dispatch strictly gated by Meta Cloud API credentials (`demo: true` / blocked when missing), `COMPLIANCE_DB_MIGRATED`, and active `WHATSAPP_COMMUNICATION` `GRANTED` consent (`assertWhatsAppConsent`). |
| `/privacy` | Admin, Doctor, Receptionist | 4-tab DPDP governance portal: Versioned Privacy Notices, Consent Records (grant/withdraw), Patient Rights & Grievances (`ACCESS`/`CORRECTION`/`ERASURE`/`WITHDRAWAL`/`GRIEVANCE`), and 9-category Retention Policies (with direct link to `/privacy-policy`). |
| `/settings` | Admin (`settings:write` for updates) | Clinic profile, registration number, GSTIN, branch address, Grievance Officer details, doctor profile, notification preferences, manual JSON export (`backup:manage`). |
| `/staff` | Admin (`staff:manage`) | Staff account directory, role assignment (`SUPER_ADMIN` protected from non-`SUPER_ADMIN` edits), Supabase Auth invite flow, active/inactive deactivation. |
| `/audit` | `SUPER_ADMIN`, `CLINIC_ADMIN` | Immutable compliance & security audit trail viewer. |

### 3.2 Server Action Modules (`21` Files under `app/actions/`)
`amendments.ts`, `analytics.ts`, `appointments.ts`, `audit.ts`, `auth.ts`, `backup.ts`, `billing.ts`, `follow-ups.ts`, `inventory.ts`, `lab.ts`, `notifications.ts`, `patients.ts`, `prescriptions.ts`, `privacy.ts`, `search.ts`, `settings.ts`, `staff.ts`, `treatments.ts`, `upload.ts`, `vitals.ts`, `whatsapp.ts`.

### 3.3 Intentionally Disabled Regulated Scope (`lib/feature-flags.ts`)
- `isVideoConsultationEnabled()` -> hardcoded `false` (until Telemedicine Practice Guidelines, 2020 controls are built)
- `isAiClinicalEnabled()` -> hardcoded `false` (until CDSCO SaMD assessment & doctor-in-the-loop review are built)
- `isOnlinePaymentsEnabled()` -> hardcoded `false` (until RBI Payment Aggregator / signed webhook controls are built)
- `isComplianceSchemaEnabled()` -> `process.env.COMPLIANCE_DB_MIGRATED === "true"` (gates compliance table writes & outbound WhatsApp dispatch)

---

## 4. Database Schema, Migrations, RLS & Storage Architecture

### 4.1 Schema Topology (`28` `public` Tables, `8` Enums)
- **Prisma Baseline (`22` Models in `prisma/schema.prisma`):**
  `Clinic`, `Branch`, `User`, `Doctor`, `Patient`, `Appointment`, `Treatment`, `Prescription`, `PrescriptionItem`, `MedicalReport`, `FollowUp`, `Invoice`, `Payment`, `InventoryItem`, `StockTransaction`, `Notification`, `AuditLog`, `Backup`, `Alert`, `Vitals`, `LabTest`, `LabOrder`.
- **Enums (`8`):**
  `UserRole`, `Gender`, `AppointmentStatus`, `PaymentStatus`, `PaymentMethod`, `FollowUpStatus`, `NotificationChannel`, `LabOrderStatus`.
- **Compliance Tables (`5`, Added via Migration `0001` & Queried via `$queryRaw`/`$executeRaw`):**
  `PrivacyNotice`, `ConsentRecord`, `PatientRightsRequest`, `RetentionPolicy`, `ClinicalAmendment` (plus compliance metadata columns on `Clinic`, `User`, `Treatment`, `Prescription`).
  - *Important Operational Note:* Because `prisma/schema.prisma` intentionally tracks only the 22 baseline models (`SCHEMA_DIFF_EXIT=2` when diffing DB -> `schema.prisma`), **never** run `prisma db push`; manage schema changes exclusively through `prisma migrate`.
- **Prisma Metadata (`1`):** `public._prisma_migrations`.

### 4.2 Applied Migration Registry (`4` Migrations on Both Staging & Production)
1. **`20260101000000_baseline_schema`** (SHA-256 `61ce3fc0e17278cd1a6c0c12bceedcf46596c0c5dba7ff7b0dda8b9f6fbee4d0`) — Reconciled pre-existing 22 tables cleanly via `prisma migrate resolve --applied`.
2. **`20261208000001_compliance_schema_and_audit`** (SHA-256 `efaa061dcb0a9c4b470d8e8b9803817ca4c2c57b53a5340fd7e0ef955df93a09`) — Added 5 compliance tables, compliance columns, `LabOrder` `ON DELETE RESTRICT`, and append-only immutability triggers (`trg_auditlog_immutable`, `trg_payment_immutable`, `trg_stocktx_immutable`) via `public.prevent_immutable_row_mutation()`.
3. **`20261208000002_supabase_rls_and_storage`** (SHA-256 `5a4ad8c183f385b13dd2ed4a7b8f25398e28e5cebeb69a32133b46ec56d080ff`) — Revoked `anon` privileges on `public`, enabled RLS across all 27 app tables, provisioned `61` policies, created private `reports` bucket (`10 MB`, `application/pdf`, `image/png`, `image/jpeg`, `image/webp`) and restricted `public-assets` (`2 MB`, `png`/`jpeg`/`webp`, SVG excluded).
4. **`20261208000003_security_advisor_hardening`** (SHA-256 `61f313676ba8c9cdbc6ed151c977edbec26cf6b069110867ed4c046f60c3b08e`) — Enabled RLS + revoked `PUBLIC`/`anon`/`authenticated` on `public._prisma_migrations`, pinned `search_path=""` on `public.prevent_immutable_row_mutation()`, moved `current_staff_record()`, `is_active_staff()`, `current_staff_clinic_id()`, and `has_staff_role(TEXT[])` into non-exposed `internal_rls` schema, and rebound all `60` helper-dependent policies.

*(Each forward migration `0001`–`0003` includes a tested-schema `rollback.sql`.)*

---

## 5. Security Controls & Advisories

### 5.1 Application & Infrastructure Controls
- **RBAC (`lib/permissions.ts`):** `PATIENT` has zero permissions (`hasPermission("PATIENT", *) === false`). Destructive actions are least-privilege (`prescription:delete` -> `SUPER_ADMIN`, `CLINIC_ADMIN`, `DOCTOR` only; `appointment:delete` -> Admin, Doctor, Receptionist only; `billing:delete_draft` -> Admin/Accountant on unpaid drafts only).
- **Multi-Factor Authentication (`lib/mfa-policy.ts`, `lib/auth.ts`, `lib/supabase/middleware.ts`):** Privileged roles (`SUPER_ADMIN`, `CLINIC_ADMIN`, `DOCTOR`) require `AAL2` TOTP by default in `NODE_ENV === "production"` (`REQUIRE_PRIVILEGED_MFA !== "false"`).
- **CSP & Security Headers (`lib/csp.ts`, `lib/supabase/middleware.ts`, `next.config.mjs`):**
  - Per-request random nonce in `script-src 'self' 'nonce-<nonce>' 'strict-dynamic'` (`'unsafe-inline'` and `'unsafe-eval'` removed in production; `0` `dangerouslySetInnerHTML` calls across the codebase).
  - `style-src 'self' 'unsafe-inline' https://fonts.googleapis.com` retained short-term because `473` JSX `style={{...}}` attributes and Recharts SVG styles are incompatible with style element nonces.
  - `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, `X-DNS-Prefetch-Control: off`, `Strict-Transport-Security: max-age=63072000; includeSubDomains`.
- **Rate Limiting (`lib/rate-limit.ts`):** Atomic Redis Lua `EVAL` sliding window using SHA-256 hashed scoped keys `clinic:rl:<prefix>:<scope>:<32-hex>`, separating staging (`stg`) and production (`prod`) cleanly on the shared Upstash instance (`failClosed` supported).
- **Upload, Validation & Document Hardening (`lib/upload-security.ts`, `lib/validation.ts`, `lib/pdf-metadata.ts`, `lib/csv.ts`):** Server magic-byte sniffing, path traversal rejection, clinic-scoped upload DB ownership checks, Zod schema whitelisting, zero hardcoded fallback doctor/clinic strings on PDFs, and CSV formula escaping.

### 5.2 Remaining Advisories & Risk Notes
- **`npm audit` / `npm audit --omit=dev` (`4` High, `0` Critical, `0` Moderate, `0` Low):**
  - `@prisma/client@6.19.3 -> prisma@6.19.3 -> @prisma/config@6.19.3 -> { deepmerge-ts@7.1.5, effect@3.21.0 }`.
  - Earlier upgrade attempt to `prisma@7.10.1` hit breaking schema/client changes (`P1012` requiring `prisma.config.ts` + `@prisma/adapter-pg`) AND still carried `3` High upstream `effect` advisories, so `prisma@^6.19.3` was retained cleanly. Runtime risk in Next.js patient HTTP handlers is low/mitigated because `@prisma/config`, `deepmerge-ts`, and `effect` live in Prisma CLI/config tooling rather than user request paths.
- **Supabase Security Advisor on Production (`mtfoprotmjalnufevkkq`):**
  - `0` `ERROR`s and `0` database function `WARN`s remain after Migration `0003`.
  - Remaining: `1` `INFO` (`public._prisma_migrations` `rls_enabled_no_policy` — intentional deny-all for `anon`/`authenticated`) and `1` `WARN` (**Auth Leaked Password Protection** disabled — requires enabling in Supabase Dashboard -> Authentication -> Password Security).

---

## 6. Legal, Privacy & DPDP Governance

The application implements technical controls aligned with [legal-applicability-matrix.md](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/docs/compliance/legal-applicability-matrix.md), [clinic-security-and-data-policies.md](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/docs/compliance/clinic-security-and-data-policies.md), and draft contracts (`clinic-developer-agreement-draft.md`, `data-processing-agreement-draft.md`, `responsibility-matrix.md`, `patient-privacy-policy-draft.md`):

- **Technical Controls Ready:** Versioned `PrivacyNotice` + public `/privacy-policy` webpage, unbundled `ConsentRecord` (no pre-checked boxes, minor guardian support, instant withdrawal blocking WhatsApp), `PatientRightsRequest` tracking gated against retention obligations, 9-category `RetentionPolicy`, `ClinicalAmendment` versioning, `AuditLog` immutability, expired medicine batch blocking, `LabOrder` `ON DELETE RESTRICT`, and zero storage of card CVV/PIN/UPI PIN.
- **Open Legal & Clinic-Owner Sign-Offs Required Before Real Patients ([legal-review-open-items.md](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/docs/compliance/legal-review-open-items.md), [production-launch-checklist.md](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/docs/compliance/production-launch-checklist.md)):**
  1. Fill verified clinic GSTIN & **Grievance Officer Name / Email / Phone** in `/settings` (currently missing on `Bhagwati Clinic` `cmrurj8qw0000ipaox8z9mfqx`).
  2. Approve retention durations for all `9` `RetentionPolicy` categories and publish an active English/Marathi `PrivacyNotice` in `/privacy` (`0` rows currently).
  3. Decide cleanup of residual `"HomeoCare Pro"` clinic row (`cmrvtjtrb0000ipy4i71ne0dj`).
  4. Confirm Supabase backup/PITR/RPO/RTO policy (`mtfoprotmjalnufevkkq` noted on Free tier without built-in PITR).
  5. Obtain Indian legal counsel & CA sign-off across DPDP transition (May 13, 2027), Maharashtra Nursing Homes Registration Act applicability, practitioner prescribing authority/eSign, Drugs & Cosmetics Rule 123 / Schedule K dispensary limits, Bio-Medical Waste Rules (MPCB + CBMWTF), CERT-In 180-day/6-hour scope, GST `SAC 9993`, and vendor DPAs.

---

## 7. Verification & Testing Evidence

1. **Code, Schema & Build (Latest on `chore/major-dependency-upgrades`):**
   - `npx prisma validate`: Valid (`prisma/schema.prisma`).
   - `npm run typecheck`: `0` TypeScript errors (`tsc --noEmit`).
   - `npx tsx --test tests/*.test.ts`: **14 / 14 passed**, `0` failed, `0` skipped.
   - `npm run build`: Compiled all **22** App Router routes + Proxy/Middleware cleanly (`DELETE_FEATURE_EXIT=0`).
   - Live local `next start` HTTP checks (`CSP_HTTP_EXIT=0`, `PRIVACY_HTTP_EXIT=0`): Confirmed `GET /` & `GET /privacy` redirect `307 -> /login`, `GET /privacy-policy` returns `200`, `12/12` inline `<script>` tags carry matching rotating nonces, and `script-src` omits `'unsafe-inline'`.
2. **Staging Verification (`gcriclqpeouwhognduyy`):**
   - Migrations `0000`–`0003` applied; `28/28` tables RLS enabled; `verify_staging_0003.ts` + `run_staging_suite.ts` + `scripts/verify-staging.ts` + `verify_staging_deep.ts` + `test_shared_upstash_prefixes.ts` all passed (`STG_FULL_SUITE_EXIT=0`, `FINAL_OPT_A_EXIT=0`).
3. **Production Backup & DB Verification (`mtfoprotmjalnufevkkq`):**
   - Pre-migration `pg_dump` (`72,847` bytes, SHA-256 `681292CBF85B98AA1911F441E1D7A18367C0862AA93802FF685D27B18CCE340E`) restored cleanly into isolated local PG 17 (`EXIT_BKP_RESTORE=0`) + `public-assets` check (`0` objects, `EXIT_STOR_BKP=0`).
   - Post-`0003` read-only production health check (`PROD_0003_DEPLOY_EXIT=0`, `PROD_HEALTH_0003_EXIT=0`) + `supabase_mcp:get_advisors`: `28/28` tables RLS enabled, `61` policies (`internal_rls.*`), `0` `anon` grants, `anon` PostgREST & RPC blocked, `3` immutable triggers active, `97` rows preserved (`AuditLog` `35 -> 42`), `reports` & `public-assets` configured, `prod` Upstash healthy, **`0` Advisor `ERROR`s / DB function `WARN`s**.
4. **Still Unverified Live:** Hosted production browser/API E2E flows with real staff `/mfa-enroll` and `COMPLIANCE_DB_MIGRATED="true"` (pending code merge/deploy), runtime execution of `0003/rollback.sql`, and Auth Leaked Password Protection toggle.

---

## 8. Environment Variables, Deployment & Rollback Runbook

### 8.1 Environment Configuration Matrix (Zero Secrets Listed)
- **Required Production Env Vars:** `DATABASE_URL` (`mtfoprotmjalnufevkkq`), `DIRECT_URL` (`mtfoprotmjalnufevkkq`), `NEXT_PUBLIC_SUPABASE_URL` (`mtfoprotmjalnufevkkq`), `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `UPSTASH_REDIS_REST_URL` (`handy-fawn-249721.upstash.io`), `UPSTASH_REDIS_REST_TOKEN`, `RATE_LIMIT_KEY_PREFIX="prod"`.
- **Gate Flags:** `REQUIRE_PRIVILEGED_MFA` (defaults to enforced in `NODE_ENV="production"` — set `"true"` explicitly in hosting env); `COMPLIANCE_DB_MIGRATED` (start `"false"`, flip `"true"` ONLY after app deploy + staff `/mfa-enroll` succeed).
- **Optional Messaging (Empty in v1 -> Safe Blocked Mode):** `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `SMS_PROVIDER_API_KEY`.
- **Git Hygiene:** `.gitignore` blocks `.env`, `.env.*` (except `!.env.example` and `!.env.staging.example`), `AGENTS.md`, `*.dump`, `*.key`, `/*.sql` (root only), `.next/`, `.next-*/`, and `docs/testing/security-audit.md`.

### 8.2 Ordered Cutover & Rollback Steps
1. **Supabase Auth Toggle:** Enable **Leaked Password Protection** in Supabase Dashboard (`mtfoprotmjalnufevkkq`).
2. **Local Merge & Release (Upon Approval):**
   - `git checkout main && git merge --ff-only chore/major-dependency-upgrades`
   - Review `git status` -> when explicitly approved for GitHub/hosting, `git push origin main` and deploy with `COMPLIANCE_DB_MIGRATED="false"` and `RATE_LIMIT_KEY_PREFIX="prod"`.
3. **MFA & Activation:** Verify login redirect + CSP console (`0` errors) -> enroll `SUPER_ADMIN` / `CLINIC_ADMIN` / `DOCTOR` TOTP via `/mfa-enroll` -> set `COMPLIANCE_DB_MIGRATED="true"` in hosting env & redeploy/restart -> configure `/settings` + `/privacy` -> run full live browser/API E2E verification.
4. **Rollback Protocol:**
   - **Feature Rollback (< 1 min):** Set `COMPLIANCE_DB_MIGRATED="false"` and restart/redeploy.
   - **Code Rollback:** Redeploy previous release (`86d0dcb` or `baseline-pre-major-upgrades` at `c3e10a3`); local `main` undo before push via `git reset --hard 86d0dcb`.
   - **DB Rollback (Maintenance Window Only):** Pause traffic, take fresh `pg_dump`, and execute `0003` -> `0002` -> `0001` `rollback.sql` scripts only if strictly necessary (`0001/rollback.sql` drops the 5 compliance tables).
