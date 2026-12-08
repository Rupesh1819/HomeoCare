# Compliance & Security Implementation Plan (Phases 3–14)

> **Status:** Prepared for SQL Migration & Scope Review before altering live database.

## 1. Migration & Database Approval Gate (First Step)
Before deploying code that references new tables, review and approve:
1. [Migration 0001 SQL](../../prisma/migrations/20261208000001_compliance_schema_and_audit/migration.sql) & [Rollback 0001](../../prisma/migrations/20261208000001_compliance_schema_and_audit/rollback.sql): Non-destructive schema extensions (`PrivacyNotice`, `ConsentRecord`, `PatientRightsRequest`, `RetentionPolicy`, `ClinicalAmendment`, versioning columns, `User.notificationPreferences`, `Clinic` compliance fields, `LabOrder` `RESTRICT` FKs, append-only triggers on `AuditLog`, `Payment`, `StockTransaction`).
2. [Migration 0002 SQL](../../prisma/migrations/20261208000002_supabase_rls_and_storage/migration.sql) & [Rollback 0002](../../prisma/migrations/20261208000002_supabase_rls_and_storage/rollback.sql): Revokes `anon` direct privileges, enables RLS on all 27 public tables, provisions private `reports` bucket (`10 MB`, PDF/PNG/JPEG/WEBP) & tightens `public-assets` (`2 MB`, images only).
3. Orphaned `"HomeoCare Pro"` clinic row (`cmrvtjtrb0000ipy4i71ne0dj`) preserved untouched until separate cleanup approval.

## 2. Sequenced Application Implementation Priorities
| Priority | Scope | Target Files |
|---|---|---|
| **1. RLS & Private Storage** | Apply reviewed Migrations 0001 & 0002 on staging/target DB + verify storage bucket CRUD & cross-role checks | `prisma/migrations/**`, `app/actions/upload.ts`, `app/actions/lab.ts` |
| **2. Privacy Notices & Separate Consents** | Unbundled granular consents (no pre-checked boxes!), notice versioning, guardian fields, DB persistence | `app/actions/privacy.ts`, `components/patients/AddPatientDrawer.tsx`, `EditPatientDrawer.tsx`, `app/(dashboard)/privacy/page.tsx` |
| **3. Patient Rights & Grievance Workflow** | DPDP Access, Correction, Retention-Gated Erasure, Withdrawal & Grievance redressal queue + UI | `app/actions/privacy.ts`, `app/(dashboard)/patients/[id]/PatientProfile.tsx`, `app/(dashboard)/privacy/page.tsx` |
| **4. Disable Future Video Consultations** | Disable `VIDEO` appointment scheduling in UI & Server Action (`videoConsultationEnabled: false` guard) + Telemedicine compliance architecture note | `components/appointments/AppointmentSchedule.tsx`, `app/actions/appointments.ts` |
| **5. Centralized Permissions & Audit Logging** | Single `lib/permissions.ts` capability matrix + IP/User-Agent & security/read/download/print audit events | `lib/permissions.ts`, `lib/audit.ts`, `app/actions/auth.ts`, `app/actions/*` |
| **6. MFA, Rate Limiting & CSP** | Supabase TOTP MFA setup/verification UI, sliding-window auth/action rate limiter, CSP header | `app/login/page.tsx`, `app/(dashboard)/settings/SettingsClient.tsx`, `lib/rate-limit.ts`, `next.config.mjs` |
| **7. Clinical & Rx Amendment History** | Immutable `ClinicalAmendment` diffs + version counter (`v1`, `v2`, reason tracking) | `app/actions/treatments.ts`, `app/actions/prescriptions.ts`, `PatientProfile.tsx` |
| **8. Pharmacy Expiry Block** | Reject expired medicine batches inside `dispensePrescription()` | `app/actions/inventory.ts` |
| **9. Dynamic Verified Rx Header** | Remove hardcoded Marathi doctor/clinic details in `PrescriptionPaper.tsx`; render verified `Clinic` / `Branch` / `Doctor` DB fields + missing-field warning | `components/prescriptions/PrescriptionPaper.tsx`, `app/actions/prescriptions.ts`, `app/actions/treatments.ts` |
| **10. Settings Persistence & Real Metrics** | Persist `User.notificationPreferences` in DB; replace static counts in `/whatsapp` (`4,821`, `91.6%`) with real DB `Notification` stats | `app/actions/settings.ts`, `app/(dashboard)/settings/SettingsClient.tsx`, `app/(dashboard)/whatsapp/page.tsx` |
| **11. Remaining Legal & Operational Docs** | Generate remaining `12` drafts under `docs/compliance/` marked `DRAFT` with `TO BE VERIFIED` / `PENDING CLINIC INPUT` placeholders | `docs/compliance/*.md` |
| **12. Compliance Testing & GO/NO-GO Report** | Execute live TypeScript/build/Vitest/RBAC/storage/RLS tests (no synthetic production contamination) + produce `compliance-test-report.md` & GO/NO-GO decision | `docs/compliance/compliance-test-report.md`, Final Report |
