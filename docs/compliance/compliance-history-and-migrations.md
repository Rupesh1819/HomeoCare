# Compliance Remediation & Database Migration History — Bhagwati Clinic

This consolidated log records the completed audit remediation phases and verified Prisma/Supabase migrations (`0000`–`0003`) across staging (`gcriclqpeouwhognduyy`) and production (`mtfoprotmjalnufevkkq`).

---

## 1. Verified Migration Registry

| Migration ID | Purpose | SQL SHA-256 | Staging (`gcriclqpeouwhognduyy`) | Production (`mtfoprotmjalnufevkkq`) |
|---|---|---|---|---|
| `20260101000000_baseline_schema` | Baseline schema reconciliation for 22 core tables (`prisma migrate resolve --applied`) | `61ce3fc0e17278cd1a6c0c12bceedcf46596c0c5dba7ff7b0dda8b9f6fbee4d0` | Applied | Applied (`2026-12-08T10:16:06Z`) |
| `20261208000001_compliance_schema_and_audit` | Adds 5 compliance tables (`PrivacyNotice`, `ConsentRecord`, `PatientRightsRequest`, `RetentionPolicy`, `ClinicalAmendment`), compliance columns, `LabOrder` `ON DELETE RESTRICT`, and append-only triggers on `AuditLog`/`Payment`/`StockTransaction` | `efaa061dcb0a9c4b470d8e8b9803817ca4c2c57b53a5340fd7e0ef955df93a09` | Applied | Applied (`2026-12-08T10:16:10Z`) |
| `20261208000002_supabase_rls_and_storage` | Revokes `anon` grants on `public`, enables RLS across all 27 app tables, creates 61 policies, creates private `reports` bucket (`10 MB`), hardens `public-assets` (`2 MB`) | `5a4ad8c183f385b13dd2ed4a7b8f25398e28e5cebeb69a32133b46ec56d080ff` | Applied | Applied (`2026-12-08T10:16:10Z`) |
| `20261208000003_security_advisor_hardening` | Enables RLS + revokes `PUBLIC`/`anon`/`authenticated` on `public._prisma_migrations`, sets `search_path=""` on `prevent_immutable_row_mutation()`, moves the 4 RLS helpers into unexposed schema `internal_rls`, rebinds 60 policies | `61f313676ba8c9cdbc6ed151c977edbec26cf6b069110867ed4c046f60c3b08e` | Applied & verified | Applied (`2026-12-08T12:26:40Z`, `0` Advisor errors/function lints) |

*Each forward migration (`0001`–`0003`) has a matching `rollback.sql` under `prisma/migrations/<migration_name>/`.*

---

## 2. Completed Remediation Summary
- **Auth, RBAC & MFA:** Enforced server-side `requireAuth` / `requirePermission` across all 19 Server Action modules, rejected `PATIENT` accounts on staff portal, protected `SUPER_ADMIN` edits/deletes, and added TOTP `AAL2` enforcement (`/mfa-enroll`, `lib/mfa-policy.ts`, `lib/auth.ts`).
- **Privacy, DPDP & Consent:** Implemented `/privacy` governance portal, public written `/privacy-policy` page, granular unbundled `ConsentRecord` tracking, WhatsApp consent guard (`lib/whatsapp/consent.ts`), versioned `ClinicalAmendment` snapshots, and feature flag `COMPLIANCE_DB_MIGRATED` gating.
- **Database, Storage & Infrastructure Hardening:** Fixed single-clinic resolution (`lib/clinic.ts`), added `Serializable` transactions on appointments/payments/stock, isolated `public` tables behind `internal_rls` RLS policies, secured private `reports` uploads (`lib/upload-security.ts`), removed hardcoded clinic/doctor metadata (`lib/pdf-metadata.ts`), enforced per-request CSP `script-src` nonces (`lib/csp.ts`), and deployed Upstash atomic Lua sliding-window rate limits (`lib/rate-limit.ts`).
- **Pre-Production Backup Drill:** Verified full production `pg_dump` (`72,847` bytes, SHA-256 `681292CBF85B98AA1911F441E1D7A18367C0862AA93802FF685D27B18CCE340E`) restored cleanly via local PostgreSQL 17.12 (`22` tables, `8` enums, `241` cols, `73` indexes, `37` FKs, `90` rows, `EXIT_BKP_RESTORE=0`) plus `public-assets` Storage inspection (`EXIT_STOR_BKP=0`).
