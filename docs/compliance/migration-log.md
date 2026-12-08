# Database Migration Log — Bhagwati Clinic

> **Policy:** No migrations are executed against live Supabase PostgreSQL without explicit review, verified pre-migration backup, and staging test verification.

| Migration ID | Purpose | Destructive Ops? | Status | Applied At | Backup Verified? |
|---|---|---|---|---|---|
| `20261208000001_compliance_schema_and_audit` | Adds `PrivacyNotice`, `ConsentRecord`, `PatientRightsRequest`, `RetentionPolicy`, `ClinicalAmendment`, `Clinic`/`User`/`Treatment`/`Prescription` compliance columns, `LabOrder` `ON DELETE RESTRICT`, append-only triggers on `AuditLog`/`Payment`/`StockTransaction` | **No** (All `ADD COLUMN IF NOT EXISTS` / `CREATE TABLE IF NOT EXISTS`; no data deleted; `"HomeoCare Pro"` untouched) | **PENDING REVIEW** | Not yet applied | Required before execution |
| `20261208000002_supabase_rls_and_storage` | Revokes `anon` grants on `public`, enables RLS on all 27 tables, creates clinic-scoped role policies, creates private `reports` bucket (`10 MB`), restricts `public-assets` (`2 MB`), secures `storage.objects` policies | **No** (`REVOKE` + RLS policies only; no table data altered) | **PENDING REVIEW** | Not yet applied | Required before execution |
