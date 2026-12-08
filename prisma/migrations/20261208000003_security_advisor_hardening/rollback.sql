-- =============================================================================
-- Rollback for Migration 0003: Security Advisor Hardening
-- Restores public.* helper signatures and RLS policy bindings, resets
-- prevent_immutable_row_mutation() search_path, and disables _prisma_migrations RLS.
-- =============================================================================

BEGIN;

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

-- Rebind policies back to public.* helpers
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

DROP POLICY IF EXISTS "reports_staff_select" ON storage.objects;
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

DROP POLICY IF EXISTS "reports_staff_insert" ON storage.objects;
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

DROP POLICY IF EXISTS "reports_admin_delete" ON storage.objects;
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

DROP POLICY IF EXISTS "public_assets_admin_write" ON storage.objects;
CREATE POLICY "public_assets_admin_write" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'public-assets'
    AND public.has_staff_role(ARRAY['SUPER_ADMIN','CLINIC_ADMIN'])
  );

DROP FUNCTION IF EXISTS internal_rls.has_staff_role(TEXT[]);
DROP FUNCTION IF EXISTS internal_rls.current_staff_clinic_id();
DROP FUNCTION IF EXISTS internal_rls.is_active_staff();
DROP FUNCTION IF EXISTS internal_rls.current_staff_record();
DROP SCHEMA IF EXISTS internal_rls;
ALTER FUNCTION public.prevent_immutable_row_mutation() RESET search_path;
ALTER TABLE "public"."_prisma_migrations" DISABLE ROW LEVEL SECURITY;

COMMIT;
