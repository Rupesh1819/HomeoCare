# Production Pre-Migration Audit (`mtfoprotmjalnufevkkq`)

> **Audit Mode:** Strictly **READ-ONLY** (`SET TRANSACTION READ ONLY` PostgreSQL catalog inspection + `npx prisma migrate diff --from-schema-datasource`).  
> **Production Freeze Preserved:** Zero tables altered, zero rows read from clinical/patient tables, zero `prisma db push` or `prisma migrate resolve` commands executed, zero permissions modified.

---

## 1. Audited Live Supabase Environment Summary

- **Supabase Project Reference:** `mtfoprotmjalnufevkkq`
- **Database Endpoint Host (Direct Port):** `aws-1-ap-south-1.pooler.supabase.com:5432`
- **Prisma Migration Table (`_prisma_migrations`):** **ABSENT** (`hasPrismaMigrations: false`, `prismaMigrationCount: 0`)
- **Public Tables Present:** **`22` tables** (`Alert`, `Appointment`, `AuditLog`, `Backup`, `Branch`, `Clinic`, `Doctor`, `FollowUp`, `InventoryItem`, `Invoice`, `LabOrder`, `LabTest`, `MedicalReport`, `Notification`, `Patient`, `Payment`, `Prescription`, `PrescriptionItem`, `StockTransaction`, `Treatment`, `User`, `Vitals`)
- **Database Schema Objects Count:** `8` PostgreSQL enums, `241` columns (excluding `_prisma_migrations`), `73` indexes, `37` foreign key constraints.
- **Compliance Schema Objects (`0001`):** **ABSENT** (`ClinicalAmendment`, `PrivacyNotice`, `ConsentRecord`, `PatientRightsRequest`, `RetentionPolicy`, and all `19` compliance columns do not exist in production yet).

---

## 2. Critical Security Posture Findings on Live Production

1. **Row Level Security (`pg_tables`):**
   - **`21` of `22` tables have `rowsecurity = false`**, including `Patient`, `Treatment`, `Prescription`, `MedicalReport`, `Invoice`, `Payment`, `User`, and `AuditLog`.
   - Only `Alert` has `rowsecurity = true`, with **`0` policies** (`policyCount = 0`).
2. **Unauthenticated `anon` Role Grants (`information_schema.role_table_grants`):**
   - The `anon` role currently holds **`SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER`** privileges across **all `22` public tables** (`anonPrivilegesCount = 22`), exposing the database to direct Supabase PostgREST queries unless blocked by RLS (which is currently disabled on 21/22 tables).
3. **Storage Buckets & Policies (`storage.buckets`, `pg_policies`):**
   - Only bucket `public-assets` exists (`public = true`, `file_size_limit = null`, `allowed_mime_types = null`).
   - Private bucket **`reports` does NOT exist yet**.
   - Zero RLS policies exist in `pg_policies` for schemas `public` or `storage` (`policyCount = 0`).
4. **Immutability Triggers (`pg_trigger`):**
   - Only the 11 built-in Supabase Storage system triggers exist (`buckets`, `objects`).
   - `AuditLog`, `Payment`, and `StockTransaction` currently have **no** append-only `BEFORE UPDATE OR DELETE` protection triggers.

---

## 3. Schema Comparison: Live Production vs `prisma/schema.prisma` vs Migrations

### Live Production vs `prisma/schema.prisma` (`npx prisma migrate diff --from-schema-datasource`)
Running `npx prisma migrate diff --from-schema-datasource prisma/schema.prisma --to-schema-datamodel prisma/schema.prisma --script` (`EXIT_DIFF=0`) compared every enum, table, column, index, and FK in live production against [prisma/schema.prisma](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/prisma/schema.prisma):
- **Result:** All `8` enums, `22` tables, `241` columns, `73` indexes, and `36` of `37` foreign keys match **100%**.
- **Single Detected Foreign-Key Inconsistency:**
  - In live production: `LabOrder_labTestId_fkey` currently has `confdeltype = 'c'` (**`ON DELETE CASCADE`**), and `LabOrder_patientId_fkey` has `confdeltype = 'c'` (**`ON DELETE CASCADE`**).
  - In `prisma/schema.prisma`: line 512 defines `labTest LabTest @relation(..., onDelete: Restrict)`, while line 510 still defines `patient Patient @relation(..., onDelete: Cascade)`.
  - **Impact & Resolution:** [20261208000001_compliance_schema_and_audit/migration.sql](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/prisma/migrations/20261208000001_compliance_schema_and_audit/migration.sql) already drops and recreates **both** `LabOrder_labTestId_fkey` and `LabOrder_patientId_fkey` with `ON DELETE RESTRICT ON UPDATE CASCADE`, cleanly resolving live production's cascade risk upon deployment. (Once `0001` is applied, update `schema.prisma` line 510 `patient` relation from `Cascade` to `Restrict` alongside adding the compliance models so zero Prisma drift remains.)

### Verified Migration SQL & Checksum Review
- **27-Table RLS Policy Coverage ([0002/migration.sql](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/prisma/migrations/20261208000002_supabase_rls_and_storage/migration.sql)):** All `22` base + `5` new compliance tables have RLS enabled (`TO authenticated`), `REVOKE ALL ... FROM anon`, `4` `SECURITY DEFINER` functions (`SET search_path = public, auth`, `OWNER TO postgres`, `EXECUTE` granted solely to `authenticated`), `PATIENT` exclusion (`role <> 'PATIENT'`), and `Doctor` + `reports` bucket clinic/folder ownership checks.
- **SQL SHA-256 Checksums Verified:**
  - `20260101000000_baseline_schema/migration.sql`: `61CE3FC0E17278CD1A6C0C12BCEEDCF46596C0C5DBA7FF7B0DDA8B9F6FBEE4D0`
  - `20261208000001_compliance_schema_and_audit/migration.sql`: `EFAA061DCB0A9C4B470D8E8B9803817CA4C2C57B53A5340FD7E0EF955DF93A09`
  - `20261208000001_compliance_schema_and_audit/rollback.sql`: `F29565ACF0545E4F04511CF9DF628978EBED470320FF8AE939DD6AC4F3734E37`
  - `20261208000002_supabase_rls_and_storage/migration.sql`: `5A4AD8C183F385B13DD2ED4A7B8F25398E28E5CEBEB69A32133B46EC56D080FF`
  - `20261208000002_supabase_rls_and_storage/rollback.sql`: `C84323AEB0FC55F34F996B7AA5E15F1F9E44EB6B3CC65D277E80B975E0650068`
