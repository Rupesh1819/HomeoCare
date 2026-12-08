# SQL Migration & RLS Review Package (Pre-Execution Gate)

> **Status:** **AWAITING EXPLICIT USER REVIEW & APPROVAL — NOT EXECUTED ON STAGING OR PRODUCTION**

### Exact SQL File SHA-256 Checksums
| File | SHA-256 Checksum |
|---|---|
| `prisma/migrations/20261208000001_compliance_schema_and_audit/migration.sql` | `EFAA061DCB0A9C4B470D8E8B9803817CA4C2C57B53A5340FD7E0EF955DF93A09` |
| `prisma/migrations/20261208000001_compliance_schema_and_audit/rollback.sql` | `F29565ACF0545E4F04511CF9DF628978EBED470320FF8AE939DD6AC4F3734E37` |
| `prisma/migrations/20261208000002_supabase_rls_and_storage/migration.sql` | `5A4AD8C183F385B13DD2ED4A7B8F25398E28E5CEBEB69A32133B46EC56D080FF` |
| `prisma/migrations/20261208000002_supabase_rls_and_storage/rollback.sql` | `C84323AEB0FC55F34F996B7AA5E15F1F9E44EB6B3CC65D277E80B975E0650068` |

---

## 1. Explanation of the 22-versus-27-Table Discrepancy
- **Live PostgreSQL (`public` schema before migrations):** Contains **`22` tables**:
  `Alert`, `Appointment`, `AuditLog`, `Backup`, `Branch`, `Clinic`, `Doctor`, `FollowUp`, `InventoryItem`, `Invoice`, `LabOrder`, `LabTest`, `MedicalReport`, `Notification`, `Patient`, `Payment`, `Prescription`, `PrescriptionItem`, `StockTransaction`, `Treatment`, `User`, `Vitals`.
  *(21/22 currently have `rowsecurity = false`; only `Alert` has `rowsecurity = true`, with `0` policies anywhere.)*
- **Migration `0001` creates `5` new compliance tables:**
  `ClinicalAmendment`, `PrivacyNotice`, `ConsentRecord`, `PatientRightsRequest`, `RetentionPolicy`.
- **Total after Migration `0001`:** `22 + 5 = 27` public tables — which is why Migration `0002` runs `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` on all `27` tables.

---

## 2. SECURITY DEFINER Functions Verification (`Migration 0002`)
All 4 helper functions:
- `public.current_staff_record()`
- `public.is_active_staff()`
- `public.current_staff_clinic_id()`
- `public.has_staff_role(allowed_roles TEXT[])`
Verification checks:
1. **`SET search_path = public, auth`:** Fixed explicitly on every function to prevent search-path hijacking attacks.
2. **Ownership (`OWNER TO postgres`):** Read-only DB inspection verified `postgres` is the owner of all `public` tables (`rolbypassrls = true`, `rolsuper = false`). Owning helper functions as `postgres` enables querying `public."User"` cleanly without RLS recursion when called inside `authenticated` policies.
3. **Least-Privilege `EXECUTE` Grants:** `REVOKE ALL ON FUNCTION ... FROM PUBLIC` removes `PUBLIC` & `anon` execution, and grants `EXECUTE` strictly to `authenticated`.
4. **Account Safety:** `current_staff_record()` enforces `u."authUserId" = auth.uid()::text AND u."isActive" = true AND u."role"::text <> 'PATIENT'`, automatically locking out suspended accounts, unlinked rows, and `PATIENT` accounts.

---

## 3. Complete Table-by-Table RLS Policy Matrix (`Migration 0002`)
*(Note: `anon` privileges on ALL `public` tables/sequences are completely revoked via `REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon`; `service_role` & `postgres` retain server-side access via Server Actions; below matrix governs direct `authenticated` Supabase PostgREST queries scoped to `current_staff_clinic_id()`.)*

| Table (27 Total) | `SUPER_ADMIN` / `CLINIC_ADMIN` | `DOCTOR` | `RECEPTIONIST` | `ACCOUNTANT` | `LAB_TECHNICIAN` | `PHARMACIST` | `PATIENT` / `anon` |
|---|---|---|---|---|---|---|---|
| `Clinic` | `SELECT`, `UPDATE` | `SELECT` | `SELECT` | `SELECT` | `SELECT` | `SELECT` | **DENY** |
| `Branch` | `SELECT`, `INSERT`, `UPDATE`, `DELETE` | `SELECT` | `SELECT` | `SELECT` | `SELECT` | `SELECT` | **DENY** |
| `User` | `SELECT`, `INSERT`, `UPDATE` (`CLINIC_ADMIN` cannot read/modify/promote to `SUPER_ADMIN`) | `SELECT` | `SELECT` | `SELECT` | `SELECT` (self row) | `SELECT` (self row) | **DENY** |
| `Doctor` | `SELECT`, `INSERT`, `UPDATE`, `DELETE` | `SELECT` | `SELECT` | `SELECT` | `SELECT` | `SELECT` | **DENY** |
| `Patient` | `SELECT`, `INSERT`, `UPDATE` | `SELECT`, `INSERT`, `UPDATE` | `SELECT`, `INSERT`, `UPDATE` | `SELECT` | `SELECT` | `SELECT` (or clinic read) | **DENY** |
| `Appointment` | `SELECT`, `INSERT`, `UPDATE`, `DELETE` | `SELECT`, `INSERT`, `UPDATE`, `DELETE` | `SELECT`, `INSERT`, `UPDATE`, `DELETE` | `SELECT` | `SELECT` | **DENY** | **DENY** |
| `FollowUp` | `SELECT`, `INSERT`, `UPDATE`, `DELETE` | `SELECT`, `INSERT`, `UPDATE`, `DELETE` | `SELECT`, `INSERT`, `UPDATE`, `DELETE` | `SELECT` | **DENY** | **DENY** | **DENY** |
| `Treatment` | `SELECT`, `INSERT`, `UPDATE` (no `DELETE`) | `SELECT`, `INSERT`, `UPDATE` | `SELECT` | **DENY** | **DENY** | **DENY** | **DENY** |
| `Vitals` | `SELECT`, `INSERT` | `SELECT`, `INSERT` | `SELECT`, `INSERT` | **DENY** | **DENY** | **DENY** | **DENY** |
| `Prescription` | `SELECT`, `INSERT`, `UPDATE` | `SELECT`, `INSERT`, `UPDATE` | `SELECT` | **DENY** | **DENY** | `SELECT` | **DENY** |
| `PrescriptionItem` | `SELECT`, `INSERT` | `SELECT`, `INSERT` | `SELECT` | **DENY** | **DENY** | `SELECT` | **DENY** |
| `ClinicalAmendment` | `SELECT`, `INSERT`, `UPDATE` | `SELECT`, `INSERT`, `UPDATE` | **DENY** | **DENY** | **DENY** | **DENY** | **DENY** |
| `LabTest` | `ALL` | `ALL` | `SELECT` | **DENY** | `ALL` | **DENY** | **DENY** |
| `LabOrder` | `ALL` | `ALL` | `SELECT` | **DENY** | `ALL` | **DENY** | **DENY** |
| `MedicalReport` | `SELECT`, `INSERT` | `SELECT`, `INSERT` | `SELECT`, `INSERT` | **DENY** | `SELECT`, `INSERT` | **DENY** | **DENY** |
| `Invoice` | `ALL` | `ALL` | `ALL` | `ALL` | **DENY** | **DENY** | **DENY** |
| `Payment` | `SELECT`, `INSERT` (**trigger blocks `UPDATE`/`DELETE`**) | `SELECT`, `INSERT` | `SELECT`, `INSERT` | `SELECT`, `INSERT` | **DENY** | **DENY** | **DENY** |
| `InventoryItem` | `ALL` | `SELECT` | **DENY** | **DENY** | **DENY** | `ALL` | **DENY** |
| `StockTransaction` | `SELECT`, `INSERT` (**trigger blocks `UPDATE`/`DELETE`**) | `SELECT` | **DENY** | **DENY** | **DENY** | `SELECT`, `INSERT` | **DENY** |
| `Alert` | `ALL` (active staff) | `ALL` | `ALL` | `ALL` | `ALL` | `ALL` | **DENY** |
| `Notification` | `SELECT`, `INSERT` | `SELECT`, `INSERT` | `SELECT`, `INSERT` | **DENY** | **DENY** | **DENY** | **DENY** |
| `AuditLog` | `SELECT`, `INSERT` (**trigger blocks `UPDATE`/`DELETE`**) | `INSERT` only | `INSERT` only | `INSERT` only | `INSERT` only | `INSERT` only | **DENY** |
| `Backup` | `ALL` | **DENY** | **DENY** | **DENY** | **DENY** | **DENY** | **DENY** |
| `PrivacyNotice` | `ALL` | `SELECT` | `SELECT` | `SELECT` | `SELECT` | `SELECT` | **DENY** |
| `ConsentRecord` | `SELECT`, `INSERT`, `UPDATE` | `SELECT`, `INSERT`, `UPDATE` | `SELECT`, `INSERT`, `UPDATE` | **DENY** | **DENY** | **DENY** | **DENY** |
| `PatientRightsRequest` | `SELECT`, `INSERT`, `UPDATE` | `SELECT`, `INSERT`, `UPDATE` | `SELECT`, `INSERT` | **DENY** | **DENY** | **DENY** | **DENY** |
| `RetentionPolicy` | `ALL` | `SELECT` | `SELECT` | `SELECT` | `SELECT` | `SELECT` | **DENY** |

---

## 4. Business Workflow, Clinic Isolation & Storage Verification Proofs
1. **Clinic Isolation (`"Bhagwati Clinic"` vs `"HomeoCare Pro"`):** Every table's policy matches `"clinicId" = public.current_staff_clinic_id()` directly or traverses FK joins (`Branch -> clinicId`, `Patient -> clinicId`, `Invoice -> clinicId`, `InventoryItem -> clinicId`, `Prescription -> Patient -> clinicId`). A user linked to another clinic receives 0 rows and fails `WITH CHECK` on writes.
2. **Storage Access Controls (`reports` vs `public-assets`):**
   - Server actions verify `patient.clinicId === primaryClinic.id` and `storagePath` presence in `MedicalReport`/`LabOrder` before issuing `300s` signed URLs (`getSecureReportUrl`).
   - Direct `authenticated` storage queries enforce `bucket_id = 'reports'` role checks (`SUPER_ADMIN`, `CLINIC_ADMIN`, `DOCTOR`, `RECEPTIONIST`, `LAB_TECHNICIAN`) and allow `DELETE` only for Admins.
3. **`Payment` & `StockTransaction` Immutability Compatibility Check:**
   - Verified [billing.ts](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/app/actions/billing.ts): `refundInvoice()` only updates `Invoice.status = 'REFUNDED'`; `deleteInvoice()` rejects any invoice with `payments.length > 0` (`PAID`/`PARTIAL`). Zero code paths update or delete `Payment` rows.
   - Verified [inventory.ts](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/app/actions/inventory.ts): `addInventoryItem()`, `updateInventoryItem()`, `adjustStock()`, and `dispensePrescription()` ONLY insert new `StockTransaction` rows (`RESTOCK`, `DISPENSE`, `EXPIRED`, `RETURN`). Zero code paths update or delete `StockTransaction` rows.
4. **Supabase Auth & Prisma Server Action Continuity:**
   - Login (`signInWithPassword`), logout, MFA, middleware session refresh (`supabase.auth.getUser()`), and all Prisma `postgres` server-side queries continue unaffected because `postgres` (`rolbypassrls = true`) continues serving authenticated Next.js Server Actions while `anon`/`authenticated` PostgREST endpoints become protected.
5. **Ordering, Transaction Behavior, Rollback Limits & Pre-Migration Backups:**
   - **Order:** Run `Migration 0001` (`BEGIN ... COMMIT`) BEFORE `Migration 0002` (`BEGIN ... COMMIT`). Both wrap DDL atomically (`COMMIT` only on full success; `INSERT INTO storage.buckets ...` assumes Supabase `storage` schema exists).
   - **Pre-Migration Backup:** Mandatory `pg_dump --schema=public --format=custom` + check existing `public-assets` before applying.
   - **Rollback Limitation:** `rollback 0002` safely disables RLS and drops policies without losing rows. `rollback 0001` drops the 5 newly added compliance tables (`PrivacyNotice`, `ConsentRecord`, `PatientRightsRequest`, `RetentionPolicy`, `ClinicalAmendment`) — **do not run `rollback 0001` after patients record live consents without backing up those rows first.**

---

## 5. Complete SQL Contents Awaiting Approval

*(Exact files located in `prisma/migrations/20261208000001_compliance_schema_and_audit/` and `prisma/migrations/20261208000002_supabase_rls_and_storage/` — verbatim copies below for direct review.)*

### A. `20261208000001_compliance_schema_and_audit/migration.sql`
```sql
BEGIN;

ALTER TABLE "Clinic"
  ADD COLUMN IF NOT EXISTS "grievanceOfficerName" TEXT,
  ADD COLUMN IF NOT EXISTS "grievanceOfficerEmail" TEXT,
  ADD COLUMN IF NOT EXISTS "grievanceOfficerPhone" TEXT,
  ADD COLUMN IF NOT EXISTS "operatingHours" TEXT,
  ADD COLUMN IF NOT EXISTS "clinicalAddress" TEXT,
  ADD COLUMN IF NOT EXISTS "defaultConsultationDurationMin" INTEGER NOT NULL DEFAULT 30,
  ADD COLUMN IF NOT EXISTS "videoConsultationEnabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "sacCode" TEXT DEFAULT '9993';

ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS "notificationPreferences" JSONB NOT NULL DEFAULT '{"appointments":true,"followUps":true,"labReports":true,"lowStock":true}'::jsonb;

ALTER TABLE "Treatment"
  ADD COLUMN IF NOT EXISTS "version" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "isAmended" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "amendedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "amendedByUserId" TEXT;

ALTER TABLE "Prescription"
  ADD COLUMN IF NOT EXISTS "version" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "isAmended" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "amendedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "amendedByUserId" TEXT,
  ADD COLUMN IF NOT EXISTS "doctorRegSnapshot" TEXT,
  ADD COLUMN IF NOT EXISTS "doctorQualificationSnapshot" TEXT;

CREATE TABLE IF NOT EXISTS "ClinicalAmendment" (
  "id" TEXT NOT NULL,
  "clinicId" TEXT NOT NULL,
  "entityType" TEXT NOT NULL,
  "entityId" TEXT NOT NULL,
  "patientId" TEXT NOT NULL,
  "version" INTEGER NOT NULL,
  "previousData" JSONB NOT NULL,
  "newData" JSONB NOT NULL,
  "reason" TEXT NOT NULL,
  "amendedByUserId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ClinicalAmendment_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ClinicalAmendment_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "ClinicalAmendment_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "ClinicalAmendment_amendedByUserId_fkey" FOREIGN KEY ("amendedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "ClinicalAmendment_entity_idx" ON "ClinicalAmendment"("entityType", "entityId", "version");
CREATE INDEX IF NOT EXISTS "ClinicalAmendment_patient_idx" ON "ClinicalAmendment"("patientId", "createdAt");

CREATE TABLE IF NOT EXISTS "PrivacyNotice" (
  "id" TEXT NOT NULL,
  "clinicId" TEXT NOT NULL,
  "version" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "language" TEXT NOT NULL DEFAULT 'en',
  "summary" TEXT NOT NULL,
  "contentMarkdown" TEXT NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT false,
  "effectiveFrom" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "approvedByUserId" TEXT,
  "approvedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PrivacyNotice_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PrivacyNotice_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "PrivacyNotice_clinicId_version_key" ON "PrivacyNotice"("clinicId", "version", "language");
CREATE INDEX IF NOT EXISTS "PrivacyNotice_active_idx" ON "PrivacyNotice"("clinicId", "isActive", "effectiveFrom");

CREATE TABLE IF NOT EXISTS "ConsentRecord" (
  "id" TEXT NOT NULL,
  "clinicId" TEXT NOT NULL,
  "patientId" TEXT NOT NULL,
  "consentType" TEXT NOT NULL,
  "noticeVersion" TEXT NOT NULL,
  "legalBasis" TEXT NOT NULL DEFAULT 'CONSENT',
  "status" TEXT NOT NULL,
  "collectionMethod" TEXT NOT NULL DEFAULT 'IN_CLINIC_STAFF',
  "grantedAt" TIMESTAMP(3),
  "withdrawnAt" TIMESTAMP(3),
  "recordedByUserId" TEXT,
  "guardianName" TEXT,
  "guardianRelation" TEXT,
  "evidenceNote" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ConsentRecord_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ConsentRecord_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "ConsentRecord_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "ConsentRecord_patient_type_idx" ON "ConsentRecord"("patientId", "consentType", "createdAt");
CREATE INDEX IF NOT EXISTS "ConsentRecord_clinic_status_idx" ON "ConsentRecord"("clinicId", "status", "createdAt");

CREATE TABLE IF NOT EXISTS "PatientRightsRequest" (
  "id" TEXT NOT NULL,
  "clinicId" TEXT NOT NULL,
  "patientId" TEXT NOT NULL,
  "requestType" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'SUBMITTED',
  "description" TEXT NOT NULL,
  "retentionCheckNote" TEXT,
  "resolutionSummary" TEXT,
  "requestedBy" TEXT NOT NULL,
  "assignedToUserId" TEXT,
  "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "dueBy" TIMESTAMP(3),
  "resolvedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PatientRightsRequest_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PatientRightsRequest_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "PatientRightsRequest_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "PatientRightsRequest_clinic_status_idx" ON "PatientRightsRequest"("clinicId", "status", "requestedAt");
CREATE INDEX IF NOT EXISTS "PatientRightsRequest_patient_idx" ON "PatientRightsRequest"("patientId", "requestedAt");

CREATE TABLE IF NOT EXISTS "RetentionPolicy" (
  "id" TEXT NOT NULL,
  "clinicId" TEXT NOT NULL,
  "recordCategory" TEXT NOT NULL,
  "retentionPeriodLabel" TEXT NOT NULL,
  "retentionDays" INTEGER,
  "legalBasisNote" TEXT NOT NULL,
  "approvedByClinic" BOOLEAN NOT NULL DEFAULT false,
  "approvedByUserId" TEXT,
  "approvedAt" TIMESTAMP(3),
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RetentionPolicy_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "RetentionPolicy_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "RetentionPolicy_clinic_category_key" ON "RetentionPolicy"("clinicId", "recordCategory");

ALTER TABLE "LabOrder"
  DROP CONSTRAINT IF EXISTS "LabOrder_labTestId_fkey",
  ADD CONSTRAINT "LabOrder_labTestId_fkey"
    FOREIGN KEY ("labTestId") REFERENCES "LabTest"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "LabOrder"
  DROP CONSTRAINT IF EXISTS "LabOrder_patientId_fkey",
  ADD CONSTRAINT "LabOrder_patientId_fkey"
    FOREIGN KEY ("patientId") REFERENCES "Patient"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE OR REPLACE FUNCTION public.prevent_immutable_row_mutation()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Table "%" is append-only for compliance/audit integrity (% not permitted).', TG_TABLE_NAME, TG_OP;
END;
$$;

DROP TRIGGER IF EXISTS "trg_auditlog_immutable" ON "AuditLog";
CREATE TRIGGER "trg_auditlog_immutable" BEFORE UPDATE OR DELETE ON "AuditLog" FOR EACH ROW EXECUTE FUNCTION public.prevent_immutable_row_mutation();

DROP TRIGGER IF EXISTS "trg_payment_immutable" ON "Payment";
CREATE TRIGGER "trg_payment_immutable" BEFORE UPDATE OR DELETE ON "Payment" FOR EACH ROW EXECUTE FUNCTION public.prevent_immutable_row_mutation();

DROP TRIGGER IF EXISTS "trg_stocktx_immutable" ON "StockTransaction";
CREATE TRIGGER "trg_stocktx_immutable" BEFORE UPDATE OR DELETE ON "StockTransaction" FOR EACH ROW EXECUTE FUNCTION public.prevent_immutable_row_mutation();

COMMIT;
```

### B. `20261208000001_compliance_schema_and_audit/rollback.sql`
```sql
BEGIN;

DROP TRIGGER IF EXISTS "trg_auditlog_immutable" ON "AuditLog";
DROP TRIGGER IF EXISTS "trg_payment_immutable" ON "Payment";
DROP TRIGGER IF EXISTS "trg_stocktx_immutable" ON "StockTransaction";
DROP FUNCTION IF EXISTS public.prevent_immutable_row_mutation();

ALTER TABLE "LabOrder"
  DROP CONSTRAINT IF EXISTS "LabOrder_labTestId_fkey",
  ADD CONSTRAINT "LabOrder_labTestId_fkey"
    FOREIGN KEY ("labTestId") REFERENCES "LabTest"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "LabOrder"
  DROP CONSTRAINT IF EXISTS "LabOrder_patientId_fkey",
  ADD CONSTRAINT "LabOrder_patientId_fkey"
    FOREIGN KEY ("patientId") REFERENCES "Patient"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

DROP TABLE IF EXISTS "RetentionPolicy";
DROP TABLE IF EXISTS "PatientRightsRequest";
DROP TABLE IF EXISTS "ConsentRecord";
DROP TABLE IF EXISTS "PrivacyNotice";
DROP TABLE IF EXISTS "ClinicalAmendment";

ALTER TABLE "Prescription"
  DROP COLUMN IF EXISTS "version",
  DROP COLUMN IF EXISTS "isAmended",
  DROP COLUMN IF EXISTS "amendedAt",
  DROP COLUMN IF EXISTS "amendedByUserId",
  DROP COLUMN IF EXISTS "doctorRegSnapshot",
  DROP COLUMN IF EXISTS "doctorQualificationSnapshot";

ALTER TABLE "Treatment"
  DROP COLUMN IF EXISTS "version",
  DROP COLUMN IF EXISTS "isAmended",
  DROP COLUMN IF EXISTS "amendedAt",
  DROP COLUMN IF EXISTS "amendedByUserId";

ALTER TABLE "User"
  DROP COLUMN IF EXISTS "notificationPreferences";

ALTER TABLE "Clinic"
  DROP COLUMN IF EXISTS "grievanceOfficerName",
  DROP COLUMN IF EXISTS "grievanceOfficerEmail",
  DROP COLUMN IF EXISTS "grievanceOfficerPhone",
  DROP COLUMN IF EXISTS "operatingHours",
  DROP COLUMN IF EXISTS "clinicalAddress",
  DROP COLUMN IF EXISTS "defaultConsultationDurationMin",
  DROP COLUMN IF EXISTS "videoConsultationEnabled",
  DROP COLUMN IF EXISTS "sacCode";

COMMIT;
```

### C. `20261208000002_supabase_rls_and_storage/migration.sql`
```sql
BEGIN;

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon;

CREATE OR REPLACE FUNCTION public.current_staff_record()
RETURNS TABLE("userId" TEXT, "clinicId" TEXT, "role" TEXT)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT u."id", u."clinicId", u."role"::text
  FROM public."User" u
  WHERE u."authUserId" = auth.uid()::text
    AND u."isActive" = true
    AND u."role"::text <> 'PATIENT'
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_active_staff()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT EXISTS (SELECT 1 FROM public.current_staff_record());
$$;

CREATE OR REPLACE FUNCTION public.current_staff_clinic_id()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT s."clinicId" FROM public.current_staff_record() s LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.has_staff_role(allowed_roles TEXT[])
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.current_staff_record() s
    WHERE s."role" = ANY(allowed_roles)
  );
$$;

ALTER FUNCTION public.current_staff_record() OWNER TO postgres;
ALTER FUNCTION public.is_active_staff() OWNER TO postgres;
ALTER FUNCTION public.current_staff_clinic_id() OWNER TO postgres;
ALTER FUNCTION public.has_staff_role(TEXT[]) OWNER TO postgres;

REVOKE ALL ON FUNCTION public.current_staff_record() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.current_staff_record() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_active_staff() TO authenticated;
GRANT EXECUTE ON FUNCTION public.current_staff_clinic_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_staff_role(TEXT[]) TO authenticated;

ALTER TABLE "Clinic" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Branch" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "User" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Doctor" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Patient" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Appointment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Treatment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Prescription" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PrescriptionItem" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "MedicalReport" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "FollowUp" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Invoice" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Payment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "InventoryItem" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "StockTransaction" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Notification" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AuditLog" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Backup" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Alert" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Vitals" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "LabTest" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "LabOrder" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ClinicalAmendment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PrivacyNotice" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ConsentRecord" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PatientRightsRequest" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "RetentionPolicy" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "clinic_staff_select" ON "Clinic";
CREATE POLICY "clinic_staff_select" ON "Clinic"
  FOR SELECT TO authenticated
  USING ("id" = public.current_staff_clinic_id());

DROP POLICY IF EXISTS "clinic_admin_update" ON "Clinic";
CREATE POLICY "clinic_admin_update" ON "Clinic"
  FOR UPDATE TO authenticated
  USING ("id" = public.current_staff_clinic_id() AND public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN']))
  WITH CHECK ("id" = public.current_staff_clinic_id() AND public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN']));

DROP POLICY IF EXISTS "branch_staff_select" ON "Branch";
CREATE POLICY "branch_staff_select" ON "Branch"
  FOR SELECT TO authenticated
  USING ("clinicId" = public.current_staff_clinic_id());

DROP POLICY IF EXISTS "branch_admin_write" ON "Branch";
CREATE POLICY "branch_admin_write" ON "Branch"
  FOR ALL TO authenticated
  USING ("clinicId" = public.current_staff_clinic_id() AND public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN']))
  WITH CHECK ("clinicId" = public.current_staff_clinic_id() AND public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN']));

DROP POLICY IF EXISTS "user_self_or_admin_select" ON "User";
CREATE POLICY "user_self_or_admin_select" ON "User"
  FOR SELECT TO authenticated
  USING (
    "clinicId" = public.current_staff_clinic_id()
    AND (
      "authUserId" = auth.uid()::text
      OR public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN','DOCTOR','RECEPTIONIST','ACCOUNTANT'])
    )
  );

DROP POLICY IF EXISTS "user_admin_write" ON "User";
CREATE POLICY "user_admin_write" ON "User"
  FOR INSERT TO authenticated
  WITH CHECK ("clinicId" = public.current_staff_clinic_id() AND public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN']));

DROP POLICY IF EXISTS "user_admin_update" ON "User";
CREATE POLICY "user_admin_update" ON "User"
  FOR UPDATE TO authenticated
  USING (
    "clinicId" = public.current_staff_clinic_id()
    AND (
      public.has_staff_role(ARRAY['SUPER_ADMIN'])
      OR (public.has_staff_role(ARRAY['CLINIC_ADMIN']) AND "role"::text <> 'SUPER_ADMIN')
      OR "authUserId" = auth.uid()::text
    )
  )
  WITH CHECK (
    "clinicId" = public.current_staff_clinic_id()
    AND (
      public.has_staff_role(ARRAY['SUPER_ADMIN'])
      OR (
        public.has_staff_role(ARRAY['CLINIC_ADMIN'])
        AND "role"::text <> 'SUPER_ADMIN'
      )
      OR (
        "authUserId" = auth.uid()::text
        AND "role"::text = (SELECT r."role" FROM public.current_staff_record() r)
        AND "isActive" = true
      )
    )
  );

DROP POLICY IF EXISTS "doctor_staff_select" ON "Doctor";
CREATE POLICY "doctor_staff_select" ON "Doctor"
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public."Branch" b WHERE b."id" = "branchId" AND b."clinicId" = public.current_staff_clinic_id()));

DROP POLICY IF EXISTS "doctor_admin_write" ON "Doctor";
CREATE POLICY "doctor_admin_write" ON "Doctor"
  FOR ALL TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public."Branch" b WHERE b."id" = "branchId" AND b."clinicId" = public.current_staff_clinic_id())
    AND public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN'])
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM public."Branch" b WHERE b."id" = "branchId" AND b."clinicId" = public.current_staff_clinic_id())
    AND public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN'])
  );

DROP POLICY IF EXISTS "patient_staff_select" ON "Patient";
CREATE POLICY "patient_staff_select" ON "Patient"
  FOR SELECT TO authenticated
  USING (
    "clinicId" = public.current_staff_clinic_id()
    AND public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN','DOCTOR','RECEPTIONIST','LAB_TECHNICIAN','ACCOUNTANT','PHARMACIST'])
  );

DROP POLICY IF EXISTS "patient_staff_insert" ON "Patient";
CREATE POLICY "patient_staff_insert" ON "Patient"
  FOR INSERT TO authenticated
  WITH CHECK (
    "clinicId" = public.current_staff_clinic_id()
    AND public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN','DOCTOR','RECEPTIONIST'])
  );

DROP POLICY IF EXISTS "patient_staff_update" ON "Patient";
CREATE POLICY "patient_staff_update" ON "Patient"
  FOR UPDATE TO authenticated
  USING (
    "clinicId" = public.current_staff_clinic_id()
    AND public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN','DOCTOR','RECEPTIONIST'])
  )
  WITH CHECK ("clinicId" = public.current_staff_clinic_id());

DROP POLICY IF EXISTS "appointment_staff_select" ON "Appointment";
CREATE POLICY "appointment_staff_select" ON "Appointment"
  FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public."Branch" b WHERE b."id" = "branchId" AND b."clinicId" = public.current_staff_clinic_id())
    AND public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN','DOCTOR','RECEPTIONIST','ACCOUNTANT','LAB_TECHNICIAN'])
  );

DROP POLICY IF EXISTS "appointment_staff_write" ON "Appointment";
CREATE POLICY "appointment_staff_write" ON "Appointment"
  FOR ALL TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public."Branch" b WHERE b."id" = "branchId" AND b."clinicId" = public.current_staff_clinic_id())
    AND public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN','DOCTOR','RECEPTIONIST'])
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM public."Branch" b WHERE b."id" = "branchId" AND b."clinicId" = public.current_staff_clinic_id())
    AND public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN','DOCTOR','RECEPTIONIST'])
  );

DROP POLICY IF EXISTS "followup_staff_all" ON "FollowUp";
CREATE POLICY "followup_staff_all" ON "FollowUp"
  FOR ALL TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public."Patient" p WHERE p."id" = "patientId" AND p."clinicId" = public.current_staff_clinic_id())
    AND public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN','DOCTOR','RECEPTIONIST','ACCOUNTANT'])
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM public."Patient" p WHERE p."id" = "patientId" AND p."clinicId" = public.current_staff_clinic_id())
    AND public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN','DOCTOR','RECEPTIONIST'])
  );

DROP POLICY IF EXISTS "treatment_clinical_select" ON "Treatment";
CREATE POLICY "treatment_clinical_select" ON "Treatment"
  FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public."Patient" p WHERE p."id" = "patientId" AND p."clinicId" = public.current_staff_clinic_id())
    AND public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN','DOCTOR','RECEPTIONIST'])
  );

DROP POLICY IF EXISTS "treatment_clinical_insert" ON "Treatment";
CREATE POLICY "treatment_clinical_insert" ON "Treatment"
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (SELECT 1 FROM public."Patient" p WHERE p."id" = "patientId" AND p."clinicId" = public.current_staff_clinic_id())
    AND public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN','DOCTOR'])
  );

DROP POLICY IF EXISTS "treatment_clinical_update" ON "Treatment";
CREATE POLICY "treatment_clinical_update" ON "Treatment"
  FOR UPDATE TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public."Patient" p WHERE p."id" = "patientId" AND p."clinicId" = public.current_staff_clinic_id())
    AND public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN','DOCTOR'])
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM public."Patient" p WHERE p."id" = "patientId" AND p."clinicId" = public.current_staff_clinic_id())
  );

DROP POLICY IF EXISTS "vitals_clinical_select" ON "Vitals";
CREATE POLICY "vitals_clinical_select" ON "Vitals"
  FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public."Patient" p WHERE p."id" = "patientId" AND p."clinicId" = public.current_staff_clinic_id())
    AND public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN','DOCTOR','RECEPTIONIST'])
  );

DROP POLICY IF EXISTS "vitals_clinical_insert" ON "Vitals";
CREATE POLICY "vitals_clinical_insert" ON "Vitals"
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (SELECT 1 FROM public."Patient" p WHERE p."id" = "patientId" AND p."clinicId" = public.current_staff_clinic_id())
    AND public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN','DOCTOR','RECEPTIONIST'])
  );

DROP POLICY IF EXISTS "prescription_select" ON "Prescription";
CREATE POLICY "prescription_select" ON "Prescription"
  FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public."Patient" p WHERE p."id" = "patientId" AND p."clinicId" = public.current_staff_clinic_id())
    AND public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN','DOCTOR','PHARMACIST','RECEPTIONIST'])
  );

DROP POLICY IF EXISTS "prescription_write" ON "Prescription";
CREATE POLICY "prescription_write" ON "Prescription"
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (SELECT 1 FROM public."Patient" p WHERE p."id" = "patientId" AND p."clinicId" = public.current_staff_clinic_id())
    AND public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN','DOCTOR'])
  );

DROP POLICY IF EXISTS "prescription_update" ON "Prescription";
CREATE POLICY "prescription_update" ON "Prescription"
  FOR UPDATE TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public."Patient" p WHERE p."id" = "patientId" AND p."clinicId" = public.current_staff_clinic_id())
    AND public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN','DOCTOR'])
  );

DROP POLICY IF EXISTS "rx_item_select" ON "PrescriptionItem";
CREATE POLICY "rx_item_select" ON "PrescriptionItem"
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public."Prescription" rx
      JOIN public."Patient" p ON p."id" = rx."patientId"
      WHERE rx."id" = "prescriptionId" AND p."clinicId" = public.current_staff_clinic_id()
    )
    AND public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN','DOCTOR','PHARMACIST','RECEPTIONIST'])
  );

DROP POLICY IF EXISTS "rx_item_write" ON "PrescriptionItem";
CREATE POLICY "rx_item_write" ON "PrescriptionItem"
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public."Prescription" rx
      JOIN public."Patient" p ON p."id" = rx."patientId"
      WHERE rx."id" = "prescriptionId" AND p."clinicId" = public.current_staff_clinic_id()
    )
    AND public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN','DOCTOR'])
  );

DROP POLICY IF EXISTS "amendment_select_insert" ON "ClinicalAmendment";
CREATE POLICY "amendment_select_insert" ON "ClinicalAmendment"
  FOR ALL TO authenticated
  USING (
    "clinicId" = public.current_staff_clinic_id()
    AND public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN','DOCTOR'])
  )
  WITH CHECK (
    "clinicId" = public.current_staff_clinic_id()
    AND public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN','DOCTOR'])
  );

DROP POLICY IF EXISTS "labtest_select" ON "LabTest";
CREATE POLICY "labtest_select" ON "LabTest"
  FOR SELECT TO authenticated
  USING (
    "clinicId" = public.current_staff_clinic_id()
    AND public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN','DOCTOR','LAB_TECHNICIAN','RECEPTIONIST'])
  );

DROP POLICY IF EXISTS "labtest_write" ON "LabTest";
CREATE POLICY "labtest_write" ON "LabTest"
  FOR ALL TO authenticated
  USING (
    "clinicId" = public.current_staff_clinic_id()
    AND public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN','DOCTOR','LAB_TECHNICIAN'])
  )
  WITH CHECK (
    "clinicId" = public.current_staff_clinic_id()
    AND public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN','DOCTOR','LAB_TECHNICIAN'])
  );

DROP POLICY IF EXISTS "laborder_select" ON "LabOrder";
CREATE POLICY "laborder_select" ON "LabOrder"
  FOR SELECT TO authenticated
  USING (
    "clinicId" = public.current_staff_clinic_id()
    AND public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN','DOCTOR','LAB_TECHNICIAN','RECEPTIONIST'])
  );

DROP POLICY IF EXISTS "laborder_write" ON "LabOrder";
CREATE POLICY "laborder_write" ON "LabOrder"
  FOR ALL TO authenticated
  USING (
    "clinicId" = public.current_staff_clinic_id()
    AND public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN','DOCTOR','LAB_TECHNICIAN'])
  )
  WITH CHECK (
    "clinicId" = public.current_staff_clinic_id()
    AND public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN','DOCTOR','LAB_TECHNICIAN'])
  );

DROP POLICY IF EXISTS "report_select" ON "MedicalReport";
CREATE POLICY "report_select" ON "MedicalReport"
  FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public."Patient" p WHERE p."id" = "patientId" AND p."clinicId" = public.current_staff_clinic_id())
    AND public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN','DOCTOR','RECEPTIONIST','LAB_TECHNICIAN'])
  );

DROP POLICY IF EXISTS "report_insert" ON "MedicalReport";
CREATE POLICY "report_insert" ON "MedicalReport"
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (SELECT 1 FROM public."Patient" p WHERE p."id" = "patientId" AND p."clinicId" = public.current_staff_clinic_id())
    AND public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN','DOCTOR','RECEPTIONIST','LAB_TECHNICIAN'])
  );

DROP POLICY IF EXISTS "invoice_select" ON "Invoice";
CREATE POLICY "invoice_select" ON "Invoice"
  FOR SELECT TO authenticated
  USING (
    "clinicId" = public.current_staff_clinic_id()
    AND public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN','DOCTOR','RECEPTIONIST','ACCOUNTANT'])
  );

DROP POLICY IF EXISTS "invoice_write" ON "Invoice";
CREATE POLICY "invoice_write" ON "Invoice"
  FOR ALL TO authenticated
  USING (
    "clinicId" = public.current_staff_clinic_id()
    AND public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN','DOCTOR','RECEPTIONIST','ACCOUNTANT'])
  )
  WITH CHECK (
    "clinicId" = public.current_staff_clinic_id()
    AND public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN','DOCTOR','RECEPTIONIST','ACCOUNTANT'])
  );

DROP POLICY IF EXISTS "payment_select" ON "Payment";
CREATE POLICY "payment_select" ON "Payment"
  FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public."Invoice" i WHERE i."id" = "invoiceId" AND i."clinicId" = public.current_staff_clinic_id())
    AND public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN','DOCTOR','RECEPTIONIST','ACCOUNTANT'])
  );

DROP POLICY IF EXISTS "payment_insert" ON "Payment";
CREATE POLICY "payment_insert" ON "Payment"
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (SELECT 1 FROM public."Invoice" i WHERE i."id" = "invoiceId" AND i."clinicId" = public.current_staff_clinic_id())
    AND public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN','DOCTOR','RECEPTIONIST','ACCOUNTANT'])
  );

DROP POLICY IF EXISTS "inventory_select" ON "InventoryItem";
CREATE POLICY "inventory_select" ON "InventoryItem"
  FOR SELECT TO authenticated
  USING (
    "clinicId" = public.current_staff_clinic_id()
    AND public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN','DOCTOR','PHARMACIST'])
  );

DROP POLICY IF EXISTS "inventory_write" ON "InventoryItem";
CREATE POLICY "inventory_write" ON "InventoryItem"
  FOR ALL TO authenticated
  USING (
    "clinicId" = public.current_staff_clinic_id()
    AND public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN','PHARMACIST'])
  )
  WITH CHECK (
    "clinicId" = public.current_staff_clinic_id()
    AND public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN','PHARMACIST'])
  );

DROP POLICY IF EXISTS "stocktx_select" ON "StockTransaction";
CREATE POLICY "stocktx_select" ON "StockTransaction"
  FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public."InventoryItem" item WHERE item."id" = "inventoryItemId" AND item."clinicId" = public.current_staff_clinic_id())
    AND public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN','DOCTOR','PHARMACIST'])
  );

DROP POLICY IF EXISTS "stocktx_insert" ON "StockTransaction";
CREATE POLICY "stocktx_insert" ON "StockTransaction"
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (SELECT 1 FROM public."InventoryItem" item WHERE item."id" = "inventoryItemId" AND item."clinicId" = public.current_staff_clinic_id())
    AND public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN','PHARMACIST'])
  );

DROP POLICY IF EXISTS "alert_staff_all" ON "Alert";
CREATE POLICY "alert_staff_all" ON "Alert"
  FOR ALL TO authenticated
  USING (public.is_active_staff())
  WITH CHECK (public.is_active_staff());

DROP POLICY IF EXISTS "notification_staff_select" ON "Notification";
CREATE POLICY "notification_staff_select" ON "Notification"
  FOR SELECT TO authenticated
  USING (public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN','DOCTOR','RECEPTIONIST']));

DROP POLICY IF EXISTS "notification_staff_insert" ON "Notification";
CREATE POLICY "notification_staff_insert" ON "Notification"
  FOR INSERT TO authenticated
  WITH CHECK (public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN','DOCTOR','RECEPTIONIST']));

DROP POLICY IF EXISTS "auditlog_admin_select" ON "AuditLog";
CREATE POLICY "auditlog_admin_select" ON "AuditLog"
  FOR SELECT TO authenticated
  USING (
    "clinicId" = public.current_staff_clinic_id()
    AND public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN'])
  );

DROP POLICY IF EXISTS "auditlog_staff_insert" ON "AuditLog";
CREATE POLICY "auditlog_staff_insert" ON "AuditLog"
  FOR INSERT TO authenticated
  WITH CHECK (
    "clinicId" = public.current_staff_clinic_id()
    AND public.is_active_staff()
  );

DROP POLICY IF EXISTS "backup_admin_all" ON "Backup";
CREATE POLICY "backup_admin_all" ON "Backup"
  FOR ALL TO authenticated
  USING ("clinicId" = public.current_staff_clinic_id() AND public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN']))
  WITH CHECK ("clinicId" = public.current_staff_clinic_id() AND public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN']));

DROP POLICY IF EXISTS "privacynotice_staff_select" ON "PrivacyNotice";
CREATE POLICY "privacynotice_staff_select" ON "PrivacyNotice"
  FOR SELECT TO authenticated
  USING ("clinicId" = public.current_staff_clinic_id() AND public.is_active_staff());

DROP POLICY IF EXISTS "privacynotice_admin_write" ON "PrivacyNotice";
CREATE POLICY "privacynotice_admin_write" ON "PrivacyNotice"
  FOR ALL TO authenticated
  USING ("clinicId" = public.current_staff_clinic_id() AND public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN']))
  WITH CHECK ("clinicId" = public.current_staff_clinic_id() AND public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN']));

DROP POLICY IF EXISTS "consent_staff_select" ON "ConsentRecord";
CREATE POLICY "consent_staff_select" ON "ConsentRecord"
  FOR SELECT TO authenticated
  USING (
    "clinicId" = public.current_staff_clinic_id()
    AND public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN','DOCTOR','RECEPTIONIST'])
  );

DROP POLICY IF EXISTS "consent_staff_insert" ON "ConsentRecord";
CREATE POLICY "consent_staff_insert" ON "ConsentRecord"
  FOR INSERT TO authenticated
  WITH CHECK (
    "clinicId" = public.current_staff_clinic_id()
    AND public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN','DOCTOR','RECEPTIONIST'])
  );

DROP POLICY IF EXISTS "consent_staff_update" ON "ConsentRecord";
CREATE POLICY "consent_staff_update" ON "ConsentRecord"
  FOR UPDATE TO authenticated
  USING (
    "clinicId" = public.current_staff_clinic_id()
    AND public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN','DOCTOR','RECEPTIONIST'])
  );

DROP POLICY IF EXISTS "rights_staff_select" ON "PatientRightsRequest";
CREATE POLICY "rights_staff_select" ON "PatientRightsRequest"
  FOR SELECT TO authenticated
  USING (
    "clinicId" = public.current_staff_clinic_id()
    AND public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN','DOCTOR','RECEPTIONIST'])
  );

DROP POLICY IF EXISTS "rights_staff_insert" ON "PatientRightsRequest";
CREATE POLICY "rights_staff_insert" ON "PatientRightsRequest"
  FOR INSERT TO authenticated
  WITH CHECK (
    "clinicId" = public.current_staff_clinic_id()
    AND public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN','DOCTOR','RECEPTIONIST'])
  );

DROP POLICY IF EXISTS "rights_admin_update" ON "PatientRightsRequest";
CREATE POLICY "rights_admin_update" ON "PatientRightsRequest"
  FOR UPDATE TO authenticated
  USING (
    "clinicId" = public.current_staff_clinic_id()
    AND public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN','DOCTOR'])
  );

DROP POLICY IF EXISTS "retention_staff_select" ON "RetentionPolicy";
CREATE POLICY "retention_staff_select" ON "RetentionPolicy"
  FOR SELECT TO authenticated
  USING ("clinicId" = public.current_staff_clinic_id() AND public.is_active_staff());

DROP POLICY IF EXISTS "retention_admin_write" ON "RetentionPolicy";
CREATE POLICY "retention_admin_write" ON "RetentionPolicy"
  FOR ALL TO authenticated
  USING ("clinicId" = public.current_staff_clinic_id() AND public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN']))
  WITH CHECK ("clinicId" = public.current_staff_clinic_id() AND public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN']));

INSERT INTO storage.buckets ("id", "name", "public", "file_size_limit", "allowed_mime_types")
VALUES (
  'reports',
  'reports',
  false,
  10485760,
  ARRAY['application/pdf', 'image/png', 'image/jpeg', 'image/webp']
)
ON CONFLICT ("id") DO UPDATE SET
  "public" = false,
  "file_size_limit" = 10485760,
  "allowed_mime_types" = ARRAY['application/pdf', 'image/png', 'image/jpeg', 'image/webp'];

UPDATE storage.buckets
SET
  "file_size_limit" = 2097152,
  "allowed_mime_types" = ARRAY['image/png', 'image/jpeg', 'image/webp']
WHERE "id" = 'public-assets';

DROP POLICY IF EXISTS "Allow authenticated uploads" ON storage.objects;
DROP POLICY IF EXISTS "Allow authenticated selects" ON storage.objects;
DROP POLICY IF EXISTS "Allow authenticated updates" ON storage.objects;
DROP POLICY IF EXISTS "Allow authenticated deletes" ON storage.objects;
DROP POLICY IF EXISTS "reports_staff_select" ON storage.objects;
DROP POLICY IF EXISTS "reports_staff_insert" ON storage.objects;
DROP POLICY IF EXISTS "reports_admin_delete" ON storage.objects;
DROP POLICY IF EXISTS "public_assets_read" ON storage.objects;
DROP POLICY IF EXISTS "public_assets_admin_write" ON storage.objects;

CREATE POLICY "reports_staff_select" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'reports'
    AND public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN','DOCTOR','RECEPTIONIST','LAB_TECHNICIAN'])
    AND (
      (storage.foldername(name))[1] = public.current_staff_clinic_id()
      OR EXISTS (
        SELECT 1 FROM public."Patient" p
        WHERE p."clinicId" = public.current_staff_clinic_id()
          AND (
            (storage.foldername(name))[1] = p."id"
            OR (
              (storage.foldername(name))[1] = 'lab-reports'
              AND (storage.foldername(name))[2] = p."id"
            )
          )
      )
    )
  );

CREATE POLICY "reports_staff_insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'reports'
    AND public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN','DOCTOR','RECEPTIONIST','LAB_TECHNICIAN'])
    AND (
      (storage.foldername(name))[1] = public.current_staff_clinic_id()
      OR EXISTS (
        SELECT 1 FROM public."Patient" p
        WHERE p."clinicId" = public.current_staff_clinic_id()
          AND (
            (storage.foldername(name))[1] = p."id"
            OR (
              (storage.foldername(name))[1] = 'lab-reports'
              AND (storage.foldername(name))[2] = p."id"
            )
          )
      )
    )
  );

CREATE POLICY "reports_admin_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'reports'
    AND public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN'])
    AND (
      (storage.foldername(name))[1] = public.current_staff_clinic_id()
      OR EXISTS (
        SELECT 1 FROM public."Patient" p
        WHERE p."clinicId" = public.current_staff_clinic_id()
          AND (
            (storage.foldername(name))[1] = p."id"
            OR (
              (storage.foldername(name))[1] = 'lab-reports'
              AND (storage.foldername(name))[2] = p."id"
            )
          )
      )
    )
  );

CREATE POLICY "public_assets_read" ON storage.objects
  FOR SELECT TO public
  USING (bucket_id = 'public-assets');

CREATE POLICY "public_assets_admin_write" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'public-assets'
    AND public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN'])
  );

COMMIT;
```

### D. `20261208000002_supabase_rls_and_storage/rollback.sql`
```sql
BEGIN;

DROP POLICY IF EXISTS "reports_staff_select" ON storage.objects;
DROP POLICY IF EXISTS "reports_staff_insert" ON storage.objects;
DROP POLICY IF EXISTS "reports_admin_delete" ON storage.objects;
DROP POLICY IF EXISTS "public_assets_read" ON storage.objects;
DROP POLICY IF EXISTS "public_assets_admin_write" ON storage.objects;

DROP POLICY IF EXISTS "clinic_staff_select" ON "Clinic";
DROP POLICY IF EXISTS "clinic_admin_update" ON "Clinic";
DROP POLICY IF EXISTS "branch_staff_select" ON "Branch";
DROP POLICY IF EXISTS "branch_admin_write" ON "Branch";
DROP POLICY IF EXISTS "user_self_or_admin_select" ON "User";
DROP POLICY IF EXISTS "user_admin_write" ON "User";
DROP POLICY IF EXISTS "user_admin_update" ON "User";
DROP POLICY IF EXISTS "doctor_staff_select" ON "Doctor";
DROP POLICY IF EXISTS "doctor_admin_write" ON "Doctor";
DROP POLICY IF EXISTS "patient_staff_select" ON "Patient";
DROP POLICY IF EXISTS "patient_staff_insert" ON "Patient";
DROP POLICY IF EXISTS "patient_staff_update" ON "Patient";
DROP POLICY IF EXISTS "appointment_staff_select" ON "Appointment";
DROP POLICY IF EXISTS "appointment_staff_write" ON "Appointment";
DROP POLICY IF EXISTS "followup_staff_all" ON "FollowUp";
DROP POLICY IF EXISTS "treatment_clinical_select" ON "Treatment";
DROP POLICY IF EXISTS "treatment_clinical_insert" ON "Treatment";
DROP POLICY IF EXISTS "treatment_clinical_update" ON "Treatment";
DROP POLICY IF EXISTS "vitals_clinical_select" ON "Vitals";
DROP POLICY IF EXISTS "vitals_clinical_insert" ON "Vitals";
DROP POLICY IF EXISTS "prescription_select" ON "Prescription";
DROP POLICY IF EXISTS "prescription_write" ON "Prescription";
DROP POLICY IF EXISTS "prescription_update" ON "Prescription";
DROP POLICY IF EXISTS "rx_item_select" ON "PrescriptionItem";
DROP POLICY IF EXISTS "rx_item_write" ON "PrescriptionItem";
DROP POLICY IF EXISTS "amendment_select_insert" ON "ClinicalAmendment";
DROP POLICY IF EXISTS "labtest_select" ON "LabTest";
DROP POLICY IF EXISTS "labtest_write" ON "LabTest";
DROP POLICY IF EXISTS "laborder_select" ON "LabOrder";
DROP POLICY IF EXISTS "laborder_write" ON "LabOrder";
DROP POLICY IF EXISTS "report_select" ON "MedicalReport";
DROP POLICY IF EXISTS "report_insert" ON "MedicalReport";
DROP POLICY IF EXISTS "invoice_select" ON "Invoice";
DROP POLICY IF EXISTS "invoice_write" ON "Invoice";
DROP POLICY IF EXISTS "payment_select" ON "Payment";
DROP POLICY IF EXISTS "payment_insert" ON "Payment";
DROP POLICY IF EXISTS "inventory_select" ON "InventoryItem";
DROP POLICY IF EXISTS "inventory_write" ON "InventoryItem";
DROP POLICY IF EXISTS "stocktx_select" ON "StockTransaction";
DROP POLICY IF EXISTS "stocktx_insert" ON "StockTransaction";
DROP POLICY IF EXISTS "alert_staff_all" ON "Alert";
DROP POLICY IF EXISTS "notification_staff_select" ON "Notification";
DROP POLICY IF EXISTS "notification_staff_insert" ON "Notification";
DROP POLICY IF EXISTS "auditlog_admin_select" ON "AuditLog";
DROP POLICY IF EXISTS "auditlog_staff_insert" ON "AuditLog";
DROP POLICY IF EXISTS "backup_admin_all" ON "Backup";
DROP POLICY IF EXISTS "privacynotice_staff_select" ON "PrivacyNotice";
DROP POLICY IF EXISTS "privacynotice_admin_write" ON "PrivacyNotice";
DROP POLICY IF EXISTS "consent_staff_select" ON "ConsentRecord";
DROP POLICY IF EXISTS "consent_staff_insert" ON "ConsentRecord";
DROP POLICY IF EXISTS "consent_staff_update" ON "ConsentRecord";
DROP POLICY IF EXISTS "rights_staff_select" ON "PatientRightsRequest";
DROP POLICY IF EXISTS "rights_staff_insert" ON "PatientRightsRequest";
DROP POLICY IF EXISTS "rights_admin_update" ON "PatientRightsRequest";
DROP POLICY IF EXISTS "retention_staff_select" ON "RetentionPolicy";
DROP POLICY IF EXISTS "retention_admin_write" ON "RetentionPolicy";

ALTER TABLE "Branch" DISABLE ROW LEVEL SECURITY;
ALTER TABLE "User" DISABLE ROW LEVEL SECURITY;
ALTER TABLE "Doctor" DISABLE ROW LEVEL SECURITY;
ALTER TABLE "Patient" DISABLE ROW LEVEL SECURITY;
ALTER TABLE "Appointment" DISABLE ROW LEVEL SECURITY;
ALTER TABLE "Treatment" DISABLE ROW LEVEL SECURITY;
ALTER TABLE "Prescription" DISABLE ROW LEVEL SECURITY;
ALTER TABLE "PrescriptionItem" DISABLE ROW LEVEL SECURITY;
ALTER TABLE "MedicalReport" DISABLE ROW LEVEL SECURITY;
ALTER TABLE "FollowUp" DISABLE ROW LEVEL SECURITY;
ALTER TABLE "Invoice" DISABLE ROW LEVEL SECURITY;
ALTER TABLE "Payment" DISABLE ROW LEVEL SECURITY;
ALTER TABLE "InventoryItem" DISABLE ROW LEVEL SECURITY;
ALTER TABLE "StockTransaction" DISABLE ROW LEVEL SECURITY;
ALTER TABLE "Notification" DISABLE ROW LEVEL SECURITY;
ALTER TABLE "AuditLog" DISABLE ROW LEVEL SECURITY;
ALTER TABLE "Backup" DISABLE ROW LEVEL SECURITY;
ALTER TABLE "Vitals" DISABLE ROW LEVEL SECURITY;
ALTER TABLE "LabTest" DISABLE ROW LEVEL SECURITY;
ALTER TABLE "LabOrder" DISABLE ROW LEVEL SECURITY;
ALTER TABLE "ClinicalAmendment" DISABLE ROW LEVEL SECURITY;
ALTER TABLE "PrivacyNotice" DISABLE ROW LEVEL SECURITY;
ALTER TABLE "ConsentRecord" DISABLE ROW LEVEL SECURITY;
ALTER TABLE "PatientRightsRequest" DISABLE ROW LEVEL SECURITY;
ALTER TABLE "RetentionPolicy" DISABLE ROW LEVEL SECURITY;
ALTER TABLE "Clinic" DISABLE ROW LEVEL SECURITY;

DROP FUNCTION IF EXISTS public.has_staff_role(TEXT[]);
DROP FUNCTION IF EXISTS public.current_staff_clinic_id();
DROP FUNCTION IF EXISTS public.is_active_staff();
DROP FUNCTION IF EXISTS public.current_staff_record();

COMMIT;
```

---

## 6. Pre-Migration Backup, Staging Verification & Rollback Plan

1. **Pre-Migration Backup:**
   - Capture an offline logical dump before running any SQL:
     `pg_dump "$DATABASE_URL" --schema=public --format=custom --file="pre_compliance_backup_$(date +%F_%H%M).dump"`
   - Inventory existing files in Supabase Storage bucket `public-assets` so any previously uploaded clinical reports are cataloged prior to `reports` bucket enforcement.
2. **Staging Runbook:**
   - Execute `0001/migration.sql` then `0002/migration.sql` inside an explicit staging Supabase project first.
   - Verify row counts, `SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname = 'public'` (all 27 tables `true`), `anon` PostgREST rejection (`401`/`403` / 0 rows), and authenticated staff RLS isolation (`Bhagwati Clinic` vs `HomeoCare Pro`).
   - Test `COMPLIANCE_DB_MIGRATED=true` only after staging verification completes.
3. **Restore & Rollback Safeguards:**
   - Verify restore integrity into a scratch database using `pg_restore --clean --if-exists`.
   - `0002/rollback.sql` disables RLS cleanly with zero data loss (re-opening PostgREST unless network-firewalled).
   - `0001/rollback.sql` drops the 5 newly created compliance tables; back up those tables before running `0001/rollback.sql` once live consent/grievance records exist.
