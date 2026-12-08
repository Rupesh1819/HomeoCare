# Production Deployment Runbook (Pre-Approved Checklist — DO NOT EXECUTE WITHOUT GO GATE)

> **Execution Gate:** **EXECUTED & VERIFIED (`PASS`) ON `mtfoprotmjalnufevkkq` (2026-12-08).**
> 1. Live staging verification on `gcriclqpeouwhognduyy` (`20260101000000_baseline_schema`, `0001`, `0002`, 8 roles, Storage, Upstash Lua, MFA TOTP) passed (**PASS**).
> 2. Verified `pg_dump` + isolated local PostgreSQL 17 `pg_restore` passed for production `mtfoprotmjalnufevkkq` (**PASS**: `72,847` bytes, SHA-256 `681292CB...`, `22` tables / `8` enums / `241` cols / `73` indexes / `37` FKs / `90` rows verified; `public-assets`: `0` objects).
> 3. Approved production deployment (`EXIT_PROD_DEPLOY=0`, `EXIT_PROD_VERIFY=0`) completed Step 2 and DB/Storage Step 3.1; remaining operator tasks are deploying the updated Next.js app build, completing privileged TOTP MFA onboarding, setting `COMPLIANCE_DB_MIGRATED="true"`, and optional cleanup of Supabase Advisor notices.

---

## 1. Confirmed Target Environment (From Read-Only Audit)
- **Supabase Project Reference:** `mtfoprotmjalnufevkkq`
- **Direct PostgreSQL Endpoint:** `DIRECT_URL` (`aws-1-ap-south-1.pooler.supabase.com:5432`, session/direct mode)
- **Pre-Deployment Schema State:** `22` base tables, `hasPrismaMigrations: false`, `LabOrder_labTestId_fkey = CASCADE`, `21/22` tables RLS disabled, `anon` holds table grants, `reports` bucket absent.

---

## 2. Maintenance Window Sequence (Strict Order)

### Step 1 — Pre-Flight & Production Freeze
1. Announce maintenance window and verify `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, and `REQUIRE_PRIVILEGED_MFA="true"` are configured in production environment.
2. Confirm privileged staff (`SUPER_ADMIN`, `CLINIC_ADMIN`, `DOCTOR`) have enrolled Supabase TOTP MFA factors so `REQUIRE_PRIVILEGED_MFA=true` does not lock out active clinicians during rollout.
3. Capture verified pre-migration `pg_dump` backup + `public-assets` Storage snapshot and confirm row/object counts.

### Step 2 — Reconcile Existing Production Baseline & Deploy Migrations `0001` -> `0002`
Because live production (`mtfoprotmjalnufevkkq`) **already holds the 22 base tables** without `_prisma_migrations`:
1. Verify SQL SHA-256 checksums match:
   - `20260101000000_baseline_schema/migration.sql`: `61CE3FC0E17278CD1A6C0C12BCEEDCF46596C0C5DBA7FF7B0DDA8B9F6FBEE4D0`
   - `20261208000001_compliance_schema_and_audit/migration.sql`: `EFAA061DCB0A9C4B470D8E8B9803817CA4C2C57B53A5340FD7E0EF955DF93A09`
   - `20261208000002_supabase_rls_and_storage/migration.sql`: `5A4AD8C183F385B13DD2ED4A7B8F25398E28E5CEBEB69A32133B46EC56D080FF`
2. Register ONLY the pre-existing 22-table baseline into `_prisma_migrations` (using `DIRECT_URL`), then apply `0001` & `0002`:
   ```bash
   npx prisma migrate resolve --applied 20260101000000_baseline_schema
   npx prisma migrate deploy
   npx prisma migrate status
   ```

### Step 3 — Post-Migration Database & Application Verification (Before Enabling Feature Flag)
1. Confirm `27/27` public tables have `rowsecurity = true`, `anon` has zero `public` table grants, `3` append-only triggers exist, and `reports` bucket has `public = false` (`10 MB`, strict MIME allowlist).
2. Deploy updated application code (`feat/compliance-privacy-security`) while `COMPLIANCE_DB_MIGRATED="false"`, verify health/login/MFA, then flip `COMPLIANCE_DB_MIGRATED="true"` and re-verify privacy notices, consent recording, amendments, billing, dispensing, and `getSecureReportUrl()`.
3. Monitor application logs and `AuditLog` (`WHATSAPP_DISPATCH_BLOCKED`, `LOGIN_FAILED`, `MFA_VERIFIED`, `REPORT_VIEWED`) for 24 hours.

---

## 3. Incident Rollback Protocol (Safe Order)
1. **Pause application traffic & background jobs first** (never run `0002/rollback.sql` blindly against live public PostgREST exposure).
2. Capture a post-incident `pg_dump` snapshot and export PostgreSQL/Auth logs.
3. Restore the verified pre-migration `pg_dump` + Storage snapshot into the target recovery instance and verify table RLS/triggers/counts before re-opening traffic.
4. Note that `0001/rollback.sql` **drops** `ClinicalAmendment`, `PrivacyNotice`, `ConsentRecord`, `PatientRightsRequest`, and `RetentionPolicy` — export those tables first if any live records were written after cutover.
