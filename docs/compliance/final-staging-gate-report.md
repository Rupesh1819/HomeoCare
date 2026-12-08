# Final Staging Gate Report (`feat/compliance-privacy-security`)

> **Gate Decision:** **CONDITIONAL HOLD / NO-GO FOR SQL EXECUTION UNTIL PREREQUISITES COMPLETED.**  
> All code-level, Storage, Service-Role, SQL RLS, and unit-test blockers are resolved. **Migration execution stays BLOCKED** until staging Supabase/Upstash credentials, `pg_dump` backup, and scratch-DB restore verification evidence are provided and explicitly approved. **Production remains STRICTLY NO-GO.**

---

## 1. Storage Security Verification

### Verified Folder Structure & Path Hardening ([lib/upload-security.ts](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/lib/upload-security.ts))
- Patient report uploads ([app/actions/upload.ts](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/app/actions/upload.ts)): `buildPatientReportStorageKey(patient.id, ext)` -> `<patientId>/<timestamp>_<uuid>.<ext>` in private bucket `reports`.
- Lab report uploads ([app/actions/lab.ts](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/app/actions/lab.ts)): `buildLabReportStorageKey(order.patientId, ext)` -> `lab-reports/<patientId>/<timestamp>_<uuid>.<ext>` in private bucket `reports`.
- Clinic logo uploads ([app/actions/upload.ts](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/app/actions/upload.ts)): `buildSafeStorageKey(["clinic", clinic.id], ext)` -> `clinic/<clinicId>/<timestamp>_<uuid>.<ext>` in bucket `public-assets`.
- Malicious key hardening applied:
  - `assertSafeKeySegment()` **rejects** (rather than silently stripping) any segment containing `..`, `/`, `\`, `\0`, whitespace, `%`, `?`, `#`, or non-`[a-zA-Z0-9_-]` characters.
  - Reserved segments (`lab-reports`, `clinic`, `public-assets`, `reports`, `admin`) are rejected as `patientId` so lab prefixes cannot be spoofed.
  - `assertSafeStoragePath()` restricts paths to 2–3 sanitized segments and strict `[a-zA-Z0-9_-]+\.[a-z0-9]{2,5}` filenames.

### Cross-Clinic & Signed URL Controls Fixed
- Fixed cross-clinic gap in `uploadReport()`, `getReports()`, and `getSecureReportUrl()` ([app/actions/upload.ts](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/app/actions/upload.ts)): fail closed if `!clinic`, filter all queries by `patient: { clinicId: clinic.id, isArchived: false }`, and remove bulk pre-signing (`3600s`) in `getReports()`.
- Fixed cross-clinic and long-TTL gaps in [app/actions/lab.ts](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/app/actions/lab.ts) and [LabDashboardClient.tsx](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/app/(dashboard)/lab-dashboard/LabDashboardClient.tsx): filter `getLabOrders`, `updateLabOrderStatus`, `uploadLabReport`, and `getPatientLabOrders` by `clinicId === currentUser.clinicId`, and eliminate the 30-day (`86400 * 30`) `LabOrder.reportUrl` persistence so completed reports use on-demand audited `300s` signed URLs via `getSecureReportUrl()`.
- **Database Storage RLS (`Migration 0002`):** `storage.objects` policies enforce `bucket_id = 'reports'` + `has_staff_role(...)` + clinic/patient folder ownership for `SELECT`, `INSERT`, and `DELETE` (`SUPER_ADMIN`/`CLINIC_ADMIN` only); zero `FOR UPDATE` policy exists on `reports` (`UPDATE` denied by default RLS).
- **Signed URL Expiry & Revocation Behavior:** Signed URLs expire in **`300s` (5 minutes)**. Note that once issued by Supabase Storage, an active signed token remains valid until its `300s` TTL expires even if the user's session is revoked mid-window (deleting/moving the object invalidates it immediately); keeping TTL at `300s` and prohibiting DB storage of pre-signed URLs limits exposure.

---

## 2. Single Supported Prisma Migration Strategy (Option B Baseline)

- **Why `prisma db push` + `prisma migrate deploy` Was Rejected:** `prisma db push` mutates schema outside `_prisma_migrations`, leaving `prisma/migrations` without an initial baseline creating the 8 enums & 22 base tables, creating drift on `migrate diff` checks and failing clean replay from empty.
- **Single Supported Execution Method (via checked-in baseline `20260101000000_baseline_schema`):**
  - Generated [20260101000000_baseline_schema/migration.sql](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/prisma/migrations/20260101000000_baseline_schema/migration.sql) offline directly from `prisma/schema.prisma` (`prisma migrate diff --from-empty --to-schema-datamodel prisma/schema.prisma --script`).
  - **Brand-new empty Supabase staging DB:** Run **`npx prisma migrate deploy`** directly over `DIRECT_URL` (PostgreSQL port 5432, bypassing PgBouncer). Prisma creates `_prisma_migrations` and executes `20260101000000_baseline_schema` -> `20261208000001_compliance_schema_and_audit` -> `20261208000002_supabase_rls_and_storage` atomically without `db push` or a shadow DB.
  - **Pre-existing un-baselined DB (already holding the 22 base tables):** Reconcile baseline history once with `npx prisma migrate resolve --applied 20260101000000_baseline_schema`, then run `npx prisma migrate deploy` (applying only `0001` & `0002`).
- **Prohibited Commands:** `npx prisma migrate dev` (bare Prisma shadow DB lacks Supabase `auth`/`storage` schemas), manual Supabase SQL Editor execution (bypasses `_prisma_migrations`), and `prisma db push` before/after compliance migrations.
- **Exact Commands (DO NOT RUN UNTIL APPROVED):**
  ```bash
  # Empty staging Supabase DB (recommended):
  npx prisma migrate deploy
  npx prisma migrate status

  # Existing pre-initialized DB (only when 22 base tables already exist):
  npx prisma migrate resolve --applied 20260101000000_baseline_schema
  npx prisma migrate deploy
  npx prisma migrate status
  ```

---

## 3. Backup and Recovery Procedure (Staging Only)

> **Evidence Status:** **NOT RUN YET** (no staging `DATABASE_URL` or staging Supabase Storage bucket is provisioned in this workspace yet; backup is NOT verified until an actual restore succeeds).

1. **PostgreSQL Database Backup:**
   ```bash
   pg_dump "$STAGING_DIRECT_URL" --schema=public --schema=auth --format=custom --no-owner --file="staging_pre_migration.dump"
   ```
   *(Capture schema + data cleanly; verify `public` row counts beforehand via `SELECT count(*) FROM "Patient";` etc.)*
2. **Supabase Storage Object Backup (`reports` and `public-assets`):**
   - Inventory and mirror all objects before Migration `0002` alters bucket/object policies (e.g., via Supabase Storage REST `list` + binary download script into an encrypted local/staging archive keyed by `<bucket>/<object_path>`).
3. **Required Extension / Schema Dependencies:** Target scratch/restore database must have Supabase `auth` and `storage` schemas initialized (restore into an isolated scratch Supabase staging branch/project or restore `--schema=public` cleanly where `auth.users` IDs match).
4. **Restore & Verification (Mandatory Before Claiming Verified Backup):**
   ```bash
   pg_restore --clean --if-exists --no-owner --dbname="$STAGING_SCRATCH_DIRECT_URL" staging_pre_migration.dump
   ```
   - Verify restored row counts across all 22 base tables (`User`, `Patient`, `Appointment`, `Treatment`, `Prescription`, `Invoice`, `Payment`, `AuditLog`) match pre-backup counts.
   - Re-upload/verify object counts and signed-URL readability in the scratch/restored Storage buckets.

---

## 4. RLS, Service-Role Authorization & Patient Access Isolation

- **27-Table RLS Coverage (`0002/migration.sql`):** All `22` base + `5` new compliance tables have RLS enabled (`rowsecurity = true`) with explicit `SELECT` / `INSERT` / `UPDATE` / `DELETE` scoping via `current_staff_clinic_id()` and `has_staff_role()`.
- **Service-Role (`createAdminClient` / `SUPABASE_SERVICE_ROLE_KEY`) Audit:** Every runtime caller is protected by server-side `requirePermission(...)` + clinic/owner checks:
  - [app/actions/upload.ts](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/app/actions/upload.ts): `uploadReport` (`report:write` + `patient.clinicId === clinic.id`), `getReports` (`report:read` + `clinicId`), `getSecureReportUrl` (`report:read` + `clinicId`), `uploadClinicLogo` (`settings:write` + `clinic.id`).
  - [app/actions/lab.ts](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/app/actions/lab.ts): `uploadLabReport` (`lab:order_write` + `order.clinicId === currentUser.clinicId`).
  - [app/actions/staff.ts](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/app/actions/staff.ts): `inviteStaff` (`staff:manage` + fail-closed rate limit + `clinic.id`), `deleteStaff` (`staff:manage` + **`dbUser.clinicId === currentUser.clinicId` check added** + `SUPER_ADMIN` guard).
  - CLI-only scripts (`scripts/setup-auth.ts`, `scripts/setup-storage.ts`) are manual operator setup scripts, never exposed as routes/Server Actions.
- **Patient Account Separation (`User.role = "PATIENT"`):**
  - Application login ([app/actions/auth.ts](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/app/actions/auth.ts)) signs out and blocks `PATIENT` accounts.
  - Server authorization ([lib/auth.ts](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/lib/auth.ts)) returns `null` for `dbUser.role === "PATIENT"`.
  - Database RLS ([migration.sql](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/prisma/migrations/20261208000002_supabase_rls_and_storage/migration.sql)) excludes `PATIENT` in `current_staff_record()` (`AND u."role"::text <> 'PATIENT'`), denying all direct `PATIENT` PostgREST & Storage access.

---

## 5. Safe Incident Rollback & Recovery Procedure

> **CRITICAL RULE:** Do **NOT** disable RLS (`0002/rollback.sql`) as a reflex first step — disabling RLS exposes all 27 tables to any holder of the project `anon`/`authenticated` JWT unless PostgREST access is first terminated.

1. **Step 1 — Stop Staging Traffic:** Shut down the staging Next.js server/preview deployment and pause any test runners or scheduled jobs immediately.
2. **Step 2 — Preserve Logs & Post-Incident State:** Export Supabase Auth/Postgres/Storage logs and capture a forensic snapshot (`pg_dump "$STAGING_DIRECT_URL" --format=custom --file="incident_snapshot.dump"`) before running any rollback DDL.
3. **Step 3 — Prefer Pre-Migration Backup Restore Over Partial DDL Rollback:** When restoring cleanly from a failed migration, keep network/PostgREST restricted and restore from `staging_pre_migration.dump` (`pg_restore`) + Storage backup, then reconcile `_prisma_migrations`.
4. **Step 4 — Destructive Rollback Warnings:**
   - `0001/rollback.sql` is **destructive**: drops `ClinicalAmendment`, `PrivacyNotice`, `ConsentRecord`, `PatientRightsRequest`, and `RetentionPolicy` (all rows in those 5 tables are lost unless exported first), drops clinic/clinical amendment columns, drops append-only triggers on `AuditLog`/`Payment`/`StockTransaction`, and reverts `LabOrder` FKs back to `ON DELETE CASCADE`.
   - `0002/rollback.sql` removes all RLS policies, `SECURITY DEFINER` helpers, and Storage policies, leaving tables open unless PostgREST is offline or patched immediately.
5. **Step 5 — Post-Restore Security Verification:** Re-run `SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname = 'public'` (verify expected state), confirm `reports` bucket has `public = false`, test `anon` rejection (`0` rows / `401`), and verify clinic isolation with [verify-staging.ts](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/scripts/verify-staging.ts).

---

## 6. Final Gate Summary & Recommendation

### Exact Verified SQL SHA-256 Checksums
| File | SHA-256 Checksum |
|---|---|
| `prisma/migrations/20261208000001_compliance_schema_and_audit/migration.sql` | `EFAA061DCB0A9C4B470D8E8B9803817CA4C2C57B53A5340FD7E0EF955DF93A09` |
| `prisma/migrations/20261208000001_compliance_schema_and_audit/rollback.sql` | `F29565ACF0545E4F04511CF9DF628978EBED470320FF8AE939DD6AC4F3734E37` |
| `prisma/migrations/20261208000002_supabase_rls_and_storage/migration.sql` | `5A4AD8C183F385B13DD2ED4A7B8F25398E28E5CEBEB69A32133B46EC56D080FF` |
| `prisma/migrations/20261208000002_supabase_rls_and_storage/rollback.sql` | `C84323AEB0FC55F34F996B7AA5E15F1F9E44EB6B3CC65D277E80B975E0650068` |

### Executed Code & Storage Security Tests
- `npx prisma validate` -> `EXIT_PRISMA=0`
- `npm run typecheck` -> `EXIT_TSC=0`
- `npx tsx --test tests/*.test.ts` -> `EXIT_TEST=0` (**12/12 unit tests passed**, including negative Storage key/path spoofing tests for malicious `patientId`, `clinicId`, reserved segments, query strings, URL-encoded traversal, and nested directories).
- **Database & Storage Backup/Restore Evidence:** **NOT RUN** (no staging Supabase target or scratch DB configured yet).

### Remaining Blockers Before Staging Execution
1. Operator must provision an isolated staging Supabase project + staging Upstash Redis instance and confirm separation from production.
2. Operator must run `pg_dump` + scratch `pg_restore` and supply verified backup/restore row/object-count evidence.
3. Operator must give explicit approval referencing the staging project before running `npx prisma migrate deploy`, `prisma/seed-staging.ts`, or `scripts/verify-staging.ts`.

### Recommendation
- **Live Staging Migration Execution Right Now:** **NO-GO** (blocked on missing staging target credentials, Upstash staging DB, and verified pre-migration `pg_dump`/`pg_restore` evidence).
- **Staging Provisioning & Backup Verification Next Step:** **GO** to provision the isolated staging resources and execute the backup + scratch-restore test, then return for final approval to run `npx prisma migrate deploy`.
