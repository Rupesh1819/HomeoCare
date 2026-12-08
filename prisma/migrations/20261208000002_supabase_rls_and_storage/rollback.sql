-- =============================================================================
-- Rollback 0002: Revert RLS Policies & Storage Bucket Restrictions
-- WARNING: Rolling back RLS opens PostgREST access unless alternative DB firewall exists.
-- Note: Does NOT delete stored objects inside `reports` or `public-assets`.
-- =============================================================================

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
