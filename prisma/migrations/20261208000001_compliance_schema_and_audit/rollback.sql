-- =============================================================================
-- Rollback 0001: Revert Compliance Schema Additions & Triggers
-- Note: Preserves all pre-existing clinic, patient, clinical, and billing rows.
-- Review carefully before running if consent/rights records already exist.
-- =============================================================================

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
