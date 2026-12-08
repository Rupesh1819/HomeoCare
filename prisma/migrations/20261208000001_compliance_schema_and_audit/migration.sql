-- =============================================================================
-- Migration 0001: Compliance Schema, Privacy/Consent Tables, Clinical Versioning,
-- FK Deletion Restrictions & Append-Only Ledger Triggers (NON-DESTRUCTIVE)
-- REVIEW REQUIRED BEFORE EXECUTION ON PRODUCTION SUPABASE
-- =============================================================================

BEGIN;

-- 1. Clinic compliance & verified letterhead fields (no synthetic defaults)
ALTER TABLE "Clinic"
  ADD COLUMN IF NOT EXISTS "grievanceOfficerName" TEXT,
  ADD COLUMN IF NOT EXISTS "grievanceOfficerEmail" TEXT,
  ADD COLUMN IF NOT EXISTS "grievanceOfficerPhone" TEXT,
  ADD COLUMN IF NOT EXISTS "operatingHours" TEXT,
  ADD COLUMN IF NOT EXISTS "clinicalAddress" TEXT,
  ADD COLUMN IF NOT EXISTS "defaultConsultationDurationMin" INTEGER NOT NULL DEFAULT 30,
  ADD COLUMN IF NOT EXISTS "videoConsultationEnabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "sacCode" TEXT DEFAULT '9993';

-- 2. Persist user notification preferences in DB instead of local React state
ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS "notificationPreferences" JSONB NOT NULL DEFAULT '{"appointments":true,"followUps":true,"labReports":true,"lowStock":true}'::jsonb;

-- 3. Clinical & Prescription Versioning Columns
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

-- 4. Clinical & Prescription Amendment History Table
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

CREATE INDEX IF NOT EXISTS "ClinicalAmendment_entity_idx"
  ON "ClinicalAmendment"("entityType", "entityId", "version");
CREATE INDEX IF NOT EXISTS "ClinicalAmendment_patient_idx"
  ON "ClinicalAmendment"("patientId", "createdAt");

-- 5. Versioned Privacy Notice Table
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

CREATE UNIQUE INDEX IF NOT EXISTS "PrivacyNotice_clinicId_version_key"
  ON "PrivacyNotice"("clinicId", "version", "language");
CREATE INDEX IF NOT EXISTS "PrivacyNotice_active_idx"
  ON "PrivacyNotice"("clinicId", "isActive", "effectiveFrom");

-- 6. Granular Patient Consent Ledger (Append-History with Explicit Status)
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

CREATE INDEX IF NOT EXISTS "ConsentRecord_patient_type_idx"
  ON "ConsentRecord"("patientId", "consentType", "createdAt");
CREATE INDEX IF NOT EXISTS "ConsentRecord_clinic_status_idx"
  ON "ConsentRecord"("clinicId", "status", "createdAt");

-- 7. Data Principal Rights & Grievance Redressal Requests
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

CREATE INDEX IF NOT EXISTS "PatientRightsRequest_clinic_status_idx"
  ON "PatientRightsRequest"("clinicId", "status", "requestedAt");
CREATE INDEX IF NOT EXISTS "PatientRightsRequest_patient_idx"
  ON "PatientRightsRequest"("patientId", "requestedAt");

-- 8. Configurable Data Retention Policy Schedule (Clinic Approval Required)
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

CREATE UNIQUE INDEX IF NOT EXISTS "RetentionPolicy_clinic_category_key"
  ON "RetentionPolicy"("clinicId", "recordCategory");

-- 9. Replace Cascade Delete on LabOrder Foreign Keys with RESTRICT (Preserve Clinical History)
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

-- 10. Append-Only Immutability Protection on AuditLog, Payment & StockTransaction
CREATE OR REPLACE FUNCTION public.prevent_immutable_row_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Table "%" is append-only for compliance/audit integrity (% not permitted).', TG_TABLE_NAME, TG_OP;
END;
$$;

DROP TRIGGER IF EXISTS "trg_auditlog_immutable" ON "AuditLog";
CREATE TRIGGER "trg_auditlog_immutable"
  BEFORE UPDATE OR DELETE ON "AuditLog"
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_immutable_row_mutation();

DROP TRIGGER IF EXISTS "trg_payment_immutable" ON "Payment";
CREATE TRIGGER "trg_payment_immutable"
  BEFORE UPDATE OR DELETE ON "Payment"
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_immutable_row_mutation();

DROP TRIGGER IF EXISTS "trg_stocktx_immutable" ON "StockTransaction";
CREATE TRIGGER "trg_stocktx_immutable"
  BEFORE UPDATE OR DELETE ON "StockTransaction"
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_immutable_row_mutation();

COMMIT;
