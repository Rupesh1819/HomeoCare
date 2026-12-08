# Database & Storage Security Specification — Bhagwati Clinic

> **Status:** **SPECIFICATION READY — PENDING MIGRATION EXECUTION APPROVAL**  
> **Target Infrastructure:** Supabase PostgreSQL (`ap-south-1` / region `TO BE VERIFIED`) + Prisma `6.19.0`

## 1. Access Boundary Architecture
1. **Direct PostgREST (`anon` key):** All privileges on `public` tables revoked from `anon`. Any unauthenticated query returns `permission denied` (`401/403`).
2. **Authenticated PostgREST (`authenticated` role):** Row Level Security (`ENABLE ROW LEVEL SECURITY`) is active on all `27` public tables. Policies resolve `auth.uid()` -> `public."User"."authUserId"` and require:
   - `"isActive" = true`
   - `"role"::text <> 'PATIENT'` (Blocks Patient accounts from staff records)
   - Matching `clinicId`
   - Least-privilege `role` match per domain (`Clinical`, `Lab`, `Billing`, `Inventory`, `Admin`)
3. **Server Actions (Prisma):** Authenticate session via Supabase SSR (`getCurrentUser()`), authorize via central `lib/permissions.ts`, and execute database writes inside transactions (`Serializable` where financial/slot race conditions apply).

## 2. Database Integrity & Immutability Controls
- **No Silent Clinical Deletions:** `LabOrder.labTestId` and `LabOrder.patientId` use `ON DELETE RESTRICT` (replacing `CASCADE`). `Patient`, `User`, and `LabTest` use soft archiving (`isArchived` / `isActive = false`).
- **Append-Only Triggers (`trg_auditlog_immutable`, `trg_payment_immutable`, `trg_stocktx_immutable`):** PostgreSQL BEFORE `UPDATE OR DELETE` triggers block modification or deletion of `AuditLog`, `Payment`, and `StockTransaction` records even from direct SQL/Prisma calls.
- **Versioned Clinical Records:** `Treatment` and `Prescription` track `version` + `isAmended` with diff snapshots stored in `ClinicalAmendment`.

## 3. Supabase Storage Security Design
- **Bucket `reports` (Private Medical Documents):**
  - `public = false`
  - `file_size_limit = 10485760` (`10 MB`)
  - `allowed_mime_types = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp']`
  - Object keys generated server-side as `${patientId}/${timestamp}_${uuid}.${ext}` (or `lab-reports/${patientId}/...`).
  - Access strictly via short-lived signed URLs after DB record ownership check (`getSecureReportUrl`).
- **Bucket `public-assets` (Clinic Logo Only):**
  - `file_size_limit = 2097152` (`2 MB`)
  - `allowed_mime_types = ['image/png', 'image/jpeg', 'image/webp']` (SVG blocked to avoid inline XSS)
  - Uploads restricted to `SUPER_ADMIN` / `CLINIC_ADMIN`.

## 4. Data Retention Categories (`RetentionPolicy` Table)
All retention durations default to unapproved placeholders requiring Clinic Owner + Indian Legal Counsel sign-off (`approvedByClinic = false`) before automated enforcement:
- `PATIENT_PROFILE` — `PENDING CLINIC INPUT`
- `MEDICAL_RECORDS` — `PENDING CLINIC INPUT` (consider NMC / Maharashtra medical record guidelines)
- `PRESCRIPTIONS` — `PENDING CLINIC INPUT`
- `LAB_REPORTS` — `PENDING CLINIC INPUT`
- `INVOICES` & `PAYMENTS` — `PENDING CLINIC INPUT` (consider Income Tax / GST 6–8 year accounting rules)
- `AUDIT_LOGS` — Minimum `180 days` baseline alignment with CERT-In 2022 (`TO BE VERIFIED`)
- `CONSENT_RECORDS` — Retained for duration of processing + statutory defense window (`PENDING CLINIC INPUT`)
- `TEMP_FILES` — Short-lived purge (`PENDING CLINIC INPUT`)
