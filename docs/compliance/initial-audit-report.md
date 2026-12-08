# Initial Compliance, Privacy & Security Audit Report — Bhagwati Clinic

> **Audit Mode:** Strictly read-only inspection of source code, `package.json`, `prisma/schema.prisma`, live PostgreSQL RLS/policies, and Supabase Storage buckets.  
> **Code / Schema Modified During Audit:** None (`0` files altered, `0` DB mutations).  
> **Previous Hardening Baseline Verified:** Phase 14 fixes in `app/actions/*.ts`, `lib/upload-security.ts`, `lib/validation.ts`, `lib/clinic.ts`, `next.config.mjs`, and `lib/csv.ts` are present on disk. This audit reports **remaining legal, database, storage, privacy, and compliance gaps** observed directly.

---

## 1. Inspected Technology & Live Infrastructure Baseline
- **Application Stack:** Next.js `15.5.29` (App Router, React `19.1.0`, TypeScript `5.7.0` strict), Prisma `6.19.0`, Supabase SSR `0.6.1`, `@supabase/supabase-js` `2.49.0`, Zod `3.24.0`.
- **Backend Surface:** `19` Server Action modules under `app/actions/*.ts`; `0` REST routes under `app/api/**`.
- **Live PostgreSQL Inspection (`pg_tables` & `pg_policies`):**
  - `21 of 22` public tables have **`rowsecurity = false`** (`Alert` is the only table with `rowsecurity = true`).
  - **`0` RLS policies** exist across `public.*` and `storage.objects`.
  - No `prisma/migrations/` directory exists (schema history relies on `prisma db push`, and the local `onDelete: Restrict` edit on `LabOrder.labTest` is not tracked in SQL migrations).
  - Live `Clinic` table still holds **2 clinic rows**: `Bhagwati Clinic` (`cmrurj8qw0000ipaox8z9mfqx`) and `HomeoCare Pro` (`cmrvtjtrb0000ipy4i71ne0dj`, 1 user, 0 patients).
- **Live Supabase Storage Inspection (`listBuckets`):**
  - Only bucket **`public-assets`** exists (`public: true`, `file_size_limit: null`, `allowed_mime_types: null`).
  - Private **`reports` bucket does NOT exist** yet in live Supabase Storage — medical report uploads via `uploadReport()` and `uploadLabReport()` will fail in live Storage until created and restricted.

---

## 2. Prioritized Audit Findings

### CRITICAL

#### `CMP-01` — PostgreSQL Row Level Security (RLS) Disabled on 21/22 Tables & Zero Policies
- **Observed Evidence:** Read-only `pg_tables` query shows `rowsecurity = false` on `Patient`, `Treatment`, `Prescription`, `PrescriptionItem`, `MedicalReport`, `LabOrder`, `LabTest`, `Invoice`, `Payment`, `Appointment`, `FollowUp`, `InventoryItem`, `StockTransaction`, `AuditLog`, `Backup`, `User`, `Doctor`, `Clinic`, `Branch`, `Notification`, and `Vitals`. `pg_policies` returned `0` rows across `public` and `storage`.
- **Risk:** Browser-exposed `NEXT_PUBLIC_SUPABASE_ANON_KEY` + Supabase PostgREST API allows bypassing Next.js Server Action authorization directly at the database layer unless RLS + default-deny/role policies are enforced.

#### `CMP-02` — Private Medical Document Bucket (`reports`) Missing & `public-assets` Unrestricted
- **Observed Evidence:** `supabase.storage.listBuckets()` returned only `public-assets` (`public: true`, no MIME allowlist, no byte limit). `reports` bucket was never provisioned in Supabase Storage, and no `storage.objects` policies exist.
- **Risk:** Patient medical reports fail to upload in live mode or could be misrouted; `public-assets` lacks MIME/size guards at bucket level.

#### `CMP-03` — Non-Compliant Privacy Notice, Unpersisted / Pre-Checked Bundled Consent & Missing Patient Rights
- **Observed Evidence:** [AddPatientDrawer.tsx](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/components/patients/AddPatientDrawer.tsx#L35) & [EditPatientDrawer.tsx](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/components/patients/EditPatientDrawer.tsx#L262) pre-check `consentChecked = true`, bundle clinical digital records and appointment communications into one UI checkbox, and discard the state without saving any database consent record, notice version, timestamp, or legal basis.
- **Missing Modules:** Versioned Privacy Notice (Marathi/English), separate granular consents (personal data, treatment, WhatsApp, SMS, future video/AI), Data Principal rights workflow (access, correction, erasure request with statutory retention gate, withdrawal, grievance redressal).

---

### HIGH

#### `CMP-04` — Future Video Consultation (`VIDEO`) Active in Appointment UI Without Telemedicine Compliance
- **Observed Evidence:** [AppointmentSchedule.tsx](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/components/appointments/AppointmentSchedule.tsx#L559) exposes `<option value="VIDEO">Video</option>` and [appointments.ts](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/app/actions/appointments.ts#L244) accepts `mode: "VIDEO"` without Telemedicine Practice Guidelines 2020 controls (doctor verification, explicit telemedicine consent, Schedule X / drug restrictions, emergency escalation, recording disabled lock).
- **Risk:** Allows scheduling video consults before regulatory requirements are implemented.

#### `CMP-05` — Incomplete Security & Clinical Audit Trail + Missing 180-Day CERT-In Controls
- **Observed Evidence:** [lib/audit.ts](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/lib/audit.ts) never captures `ipAddress` or `userAgent` (columns exist in schema but stay `NULL`). Missing audit events for: `LOGIN_SUCCESS`, `LOGIN_FAILED`, `LOGOUT`, `PATIENT_VIEWED`, `REPORT_VIEWED`/`REPORT_DOWNLOADED`, `PRESCRIPTION_PRINTED`/`PDF_GENERATED`, `CONSENT_*`, and `GRIEVANCE_*`. `AuditLog` lacks database immutability/append-only rules (`UPDATE`/`DELETE` restriction) and 180-day retention verification.

#### `CMP-06` — Missing MFA, Login Brute-Force Rate Limiting & Content-Security-Policy (CSP)
- **Observed Evidence:** [app/login/page.tsx](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/app/login/page.tsx) & [app/actions/auth.ts](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/app/actions/auth.ts) have no Supabase Auth TOTP MFA challenge/enrollment UI for `SUPER_ADMIN` / `DOCTOR`, and no application-level rate limiting on failed logins or Server Actions. [next.config.mjs](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/next.config.mjs) includes 6 security headers but lacks a `Content-Security-Policy` header.

#### `CMP-07` — Hardcoded Clinic / Doctor Identity in Prescriptions Instead of Dynamic Verified Records
- **Observed Evidence:** [PrescriptionPaper.tsx](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/components/prescriptions/PrescriptionPaper.tsx) hardcodes `"भगवती क्लिनिक"`, `"डॉ. मधुकर तकपिरे"`, `"रेजि. नं. २५७०५"`, clinic timings, and Navgaon address in JSX instead of reading verified `Clinic`, `Branch`, and `Doctor.registrationNo` / `Doctor.qualification` DB fields.

#### `CMP-08` — Unencrypted Plaintext PHI Backups, No Restore Workflow & Unverified Retention
- **Observed Evidence:** [backup.ts](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/app/actions/backup.ts) exports plaintext JSON locally and logs a row in `Backup`; no Storage object backup/restore procedure, no database restore workflow, no automated retention schedule enforcement, and Supabase plan PITR status is unverified.

#### `CMP-09` — No Tracked Prisma Migrations (`prisma/migrations` Missing) & `ACCOUNTANT` RBAC Check
- **Observed Evidence:** Schema changes in `prisma/schema.prisma` (including `LabOrder.labTest` `onDelete: Restrict`) are untracked without SQL migration files, risking drift between Prisma schema and live Supabase PostgreSQL.

---

### MEDIUM

#### `CMP-10` — Missing Clinical Versioning & Amendment History on EMR & Prescriptions
- **Observed Evidence:** `Treatment` and `Prescription` models have no version numbers, amendment audit history, or `amendedFromId` trace; once created, clinical corrections have no structured versioned amendment workflow.

#### `CMP-11` — Missing GST Exemption Classification (`SAC 9993`) & Pharmacy Dispense Expiry Safeguard
- **Observed Evidence:** [billing.ts](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/app/actions/billing.ts) supports raw `tax` and `Invoice.total`, and `Clinic.gstin` exists, without explicitly distinguishing GST-exempt clinical consultation services (`SAC 9993`) vs. taxable goods/cosmetic items or printing SAC/GST breakdown. In [inventory.ts](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/app/actions/inventory.ts), `dispensePrescription()` permits dispensing even if `item.expiryDate <= now` (should block expired batch dispensing!).

#### `CMP-12` — Non-Persisting Settings Controls & Demo Data Residue
- **Observed Evidence:** Notification toggles (`notifPrefs`) in [SettingsClient.tsx](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/app/(dashboard)/settings/SettingsClient.tsx#L167) stay in React local state and never persist to DB. [whatsapp/page.tsx](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/app/(dashboard)/whatsapp/page.tsx) shows static placeholder delivery counts (`4,821`, `91.6%`). [lib/data.ts](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/lib/data.ts) holds synthetic sample arrays imported by [lib/store.ts](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/lib/store.ts).

#### `CMP-13` — Lack of Third-Party Vendor Safeguards & Orphaned Second `Clinic` Row
- **Observed Evidence:** Live database contains a residual `"HomeoCare Pro"` clinic row alongside `"Bhagwati Clinic"`. No vendor DPA/data-residency register exists for Supabase, hosting provider, or future WhatsApp/payment/AI providers.

#### `CMP-14` — Dependency Advisories Requiring Planned Major Upgrades
- **Observed Evidence:** `npm audit` shows `0` Critical advisories and `7` advisories (`6` High, `1` Moderate) tied to semver-major upgrades (`next@16`, `prisma@7`, `zod@4`).

---

### LOW / INFORMATIONAL

#### `CMP-15` — Feature Status Confirmation (AI Assistance & Online Payment Gateway)
- **AI Medical Assistance:** **NOT IMPLEMENTED** — `.ai-note` panels in UI are static helper copy; zero LLM APIs, SDKs, or inference routes exist.
- **Online Payment Gateway:** **NOT IMPLEMENTED** — no Razorpay/Stripe/Cashfree SDK or webhook route exists; billing captures manual payment method & receipt references only.
- **WhatsApp / SMS Notifications:** **DEMO MODE ONLY** (`v2` deferred by user) — `sendWhatsAppMessage()` logs to `Notification` in Demo Mode when Meta env vars are unset; SMS integration has no provider implementation yet.
- **Legal Documents & Policies:** None currently exist under `docs/compliance/`.
