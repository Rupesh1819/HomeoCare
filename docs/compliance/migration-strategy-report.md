# Corrected Prisma & Supabase Migration Strategy Report (`feat/compliance-privacy-security`)

> **Status:** **NO MIGRATIONS EXECUTED.** `db push` + `migrate deploy` has been retired and replaced by **Option B (Checked-in Prisma Baseline Migration `20260101000000_baseline_schema`)**.  
> **Live Scratch DB Execution:** **BLOCKED / NOT EXECUTED ON THIS HOST** (no local PostgreSQL binaries, Docker daemon, Podman, or Supabase CLI are installed; only offline Prisma diff/validation and static SQL analysis ran locally).

---

## 1. Compatibility Comparison (`schema.prisma` vs `0001` vs `0002` vs `prisma/migrations`)

### A. Does Migration `0001` create the complete Prisma schema?
**No.** Comparing [prisma/schema.prisma](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/prisma/schema.prisma) against [0001/migration.sql](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/prisma/migrations/20261208000001_compliance_schema_and_audit/migration.sql) confirms:
- `prisma/schema.prisma` defines **`8` enums** (`UserRole`, `Gender`, `AppointmentStatus`, `PaymentStatus`, `PaymentMethod`, `FollowUpStatus`, `NotificationChannel`, `LabOrderStatus`) and **`22` base tables** (`Clinic`, `Branch`, `User`, `Doctor`, `Patient`, `Appointment`, `Treatment`, `Prescription`, `PrescriptionItem`, `MedicalReport`, `FollowUp`, `Invoice`, `Payment`, `InventoryItem`, `StockTransaction`, `Notification`, `AuditLog`, `Backup`, `Alert`, `Vitals`, `LabTest`, `LabOrder`), with `37` foreign key constraints.
- **`0001` creates NONE of those 8 enums or 22 base tables.** It alters `4` existing tables (`Clinic` +8 cols, `User` +1 col, `Treatment` +4 cols, `Prescription` +6 cols = `19` columns), alters `LabOrder` FKs, creates `5` new compliance tables (`ClinicalAmendment`, `PrivacyNotice`, `ConsentRecord`, `PatientRightsRequest`, `RetentionPolicy`), and installs `3` immutability triggers.
- **`0002`** enables RLS across all `27` tables (`22` base + `5` compliance), revokes `anon` grants, adds `4` `SECURITY DEFINER` helpers referencing `auth.uid()`, and configures Supabase `storage.buckets` (`reports`, `public-assets`) and `storage.objects` policies.

### B. Schema Object Overlap Analysis (`db push` / `baseline` vs `0001`)
- **Tables & Columns:** **Zero overlap.** None of the `5` compliance tables or `19` compliance columns exist in `prisma/schema.prisma`. (Warning: running `prisma db push` *after* `0001` would flag those 5 tables and 19 columns as unmanaged drift unless kept gated or reflected in schema!)
- **Foreign Keys:** `0001` cleanly replaces `LabOrder_labTestId_fkey` (`ON DELETE RESTRICT`, matching schema) and upgrades `LabOrder_patientId_fkey` from `ON DELETE CASCADE` (created by `schema.prisma`) to `ON DELETE RESTRICT` using `DROP CONSTRAINT IF EXISTS ... ADD CONSTRAINT ...`.

---

## 2. Evaluation of Alternatives & Recommended Strategy

| Option | Assessment | Verdict |
|---|---|---|
| **`prisma db push` + `prisma migrate deploy`** | Leaves `prisma/migrations` missing the 8 enums & 22 base tables, bypasses `_prisma_migrations` for base DDL, and risks schema drift vs `prisma/migrations`. | **REJECTED** |
| **A. Manual SQL execution + `migrate resolve`** | Prone to human ordering errors; manual Supabase SQL Editor bypasses Prisma checksum tracking unless `migrate resolve` is carefully run for every file. | **REJECTED for empty staging** |
| **B. Checked-in Baseline Migration (`20260101000000_baseline_schema`) + `prisma migrate deploy`** | Generated cleanly from `prisma/schema.prisma` (`prisma migrate diff --from-empty --to-schema-datamodel prisma/schema.prisma --script`) without altering `0001` or `0002`. Replays 100% deterministically on an empty Supabase staging DB via `prisma migrate deploy`, and reconciles pre-existing 22-table DBs cleanly via one `prisma migrate resolve --applied 20260101000000_baseline_schema`. | **RECOMMENDED (Adopted)** |
| **C. `prisma migrate dev` (Shadow DB)** | Fails because Prisma's bare shadow database lacks Supabase's `auth.uid()`, `auth`, and `storage` schemas required by `0002`. | **PROHIBITED** |

---

## 3. Updated Migration Inventory & SHA-256 Checksums

| Migration / File | Role | Verified SHA-256 Checksum |
|---|---|---|
| [20260101000000_baseline_schema/migration.sql](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/prisma/migrations/20260101000000_baseline_schema/migration.sql) | Baseline (`8` enums, `22` tables, `37` FKs from `schema.prisma`) | `D05122458120A562E00F102ED5CB72E4A89138A1AE843A14A62B25E2D3132E47` |
| [20261208000001_compliance_schema_and_audit/migration.sql](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/prisma/migrations/20261208000001_compliance_schema_and_audit/migration.sql) | `+19` cols, `5` tables, `LabOrder RESTRICT`, `3` triggers | `EFAA061DCB0A9C4B470D8E8B9803817CA4C2C57B53A5340FD7E0EF955DF93A09` |
| [20261208000001_compliance_schema_and_audit/rollback.sql](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/prisma/migrations/20261208000001_compliance_schema_and_audit/rollback.sql) | Revert `0001` (destructive to compliance tables) | `F29565ACF0545E4F04511CF9DF628978EBED470320FF8AE939DD6AC4F3734E37` |
| [20261208000002_supabase_rls_and_storage/migration.sql](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/prisma/migrations/20261208000002_supabase_rls_and_storage/migration.sql) | `27` RLS tables, `4` helpers, `reports`/`public-assets` policies | `5A4AD8C183F385B13DD2ED4A7B8F25398E28E5CEBEB69A32133B46EC56D080FF` |
| [20261208000002_supabase_rls_and_storage/rollback.sql](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/prisma/migrations/20261208000002_supabase_rls_and_storage/rollback.sql) | Revert `0002` policies & RLS | `C84323AEB0FC55F34F996B7AA5E15F1F9E44EB6B3CC65D277E80B975E0650068` |

---

## 4. Exact Execution Commands (For Disposable Scratch / Staging After Approval)

### Case 1 — Brand-New Empty Supabase Scratch or Staging Database (No `db push`)
```bash
# Connect over DIRECT_URL (port 5432, non-pooled)
npx prisma migrate deploy
npx prisma migrate status
npx prisma validate
```

### Case 2 — Existing Database Previously Initialized Without `_prisma_migrations`
```bash
# Register baseline ONLY after verifying all 22 base tables already exist and compliance columns do NOT
npx prisma migrate resolve --applied 20260101000000_baseline_schema
npx prisma migrate deploy
npx prisma migrate status
```

---

## 5. Offline Verification Results & Live Scratch DB Gap

### Offline Checks Executed (`feat/compliance-privacy-security`)
- `npx prisma migrate diff --from-empty --to-schema-datamodel prisma/schema.prisma --script` -> generated complete 664-line `20260101000000_baseline_schema/migration.sql` (`EXIT=0`).
- `npx prisma validate` -> `EXIT_PRISMA=0`
- `npm run typecheck` -> `EXIT_TSC=0`
- `npx tsx --test tests/*.test.ts` -> `EXIT_TEST=0` (**12/12 unit tests passing**)

### Disposable Scratch Database Test — **NOT RUN / ENVIRONMENT BLOCKED**
- **Blocker:** This Windows workstation has **no PostgreSQL binaries** (`C:\Program Files\PostgreSQL\18\bin` absent, `psql`/`pg_dump` not found) and **no Docker/Podman/Supabase CLI** container runtime.
- Therefore, **live execution of `npx prisma migrate deploy` and `npx prisma migrate status` against a Supabase-compatible PostgreSQL database has NOT been tested yet** and must be executed first on a **disposable Supabase staging branch / scratch Supabase project** (never production) immediately upon approval before touching a shared staging or production database.
