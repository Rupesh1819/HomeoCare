# Functional Test Cases — Bhagwati Clinic

| ID | Module | Scenario | Status | Notes |
|---|---|---|---|---|
| `FT-AUTH-01` | Authentication | Login / logout via Supabase Auth & inactive-user check (`app/actions/auth.ts`) | **CANNOT VERIFY** (Runtime) / **PASS** (Code) | Requires isolated Supabase test auth users for live run; `isActive` verified in `login()` & `getCurrentUser()`. |
| `FT-AUTH-02` | Authentication | Reject `UserRole.PATIENT` on staff portal (`lib/auth.ts`) | **PASS** (Remediated) | Added explicit `dbUser.role === "PATIENT"` check in `getCurrentUser()`. |
| `FT-AUTH-03` | Staff | Prevent `CLINIC_ADMIN` modifying/deleting `SUPER_ADMIN` (`app/actions/staff.ts`) | **PASS** (Remediated) | Added `SUPER_ADMIN` guard in `updateStaff()` & `deleteStaff()`. |
| `FT-AUTH-04` | Staff | Do not expose plaintext password in `inviteStaff()` return toast | **PASS** (Remediated) | Password validation (`min(8)`) added and plaintext password removed from response message. |
| `FT-PAT-01` | Patients | Register patient, validate fields & prevent duplicate `(mobile + firstName)` (`app/actions/patients.ts`) | **PASS** (Remediated) | Zod validation (`createPatientSchema`) + duplicate check + retry-safe sequential ID added. |
| `FT-PAT-02` | Patients | Edit patient details without mass assignment (`updatePatient`) | **PASS** (Remediated) | Strict field whitelist via `updatePatientSchema`. |
| `FT-PAT-03` | Patients | Archived patient lookup excluded from `getPatientById()` | **PASS** (Remediated) | Added `isArchived: false` filter. |
| `FT-APPT-01` | Appointments | Prevent overlapping doctor slots & atomic booking (`app/actions/appointments.ts`) | **PASS** (Remediated) | Conflict check & creation wrapped in `Serializable` transaction. |
| `FT-REC-01` | Clinical & Vitals | Validate physiological bounds and numeric values (`app/actions/vitals.ts`) | **PASS** (Remediated) | Added `vitalsSchema` checking `NaN`, BP format, HR/weight/temp bounds. |
| `FT-RX-01` | Prescriptions & Consultation | Unified consultation save + multi-remedy + lab orders + auto-invoice (`treatments.ts`, `prescriptions.ts`) | **PASS** | Verified end-to-end transaction & shared `PrescriptionPaper` PDF export. |
| `FT-RX-02` | Prescriptions | Post-creation prescription edit/amendment screen | **NOT IMPLEMENTED** | New creation, print, PDF, and history are implemented; amendment screen not implemented. |
| `FT-BILL-01` | Billing & Payments | Generate invoice, partial payments, serialize concurrent `recordPayment`, block `PAID` delete (`billing.ts`) | **PASS** (Remediated) | Wrapped `createInvoice` & `recordPayment` in transactions; blocked deletion of paid/partial invoices. |
| `FT-INV-01` | Inventory | Negative stock prevention & stock ledger audit on batch edits (`inventory.ts`) | **PASS** (Remediated) | Added `inventoryCreateSchema`, `inventoryUpdateSchema`, and `StockTransaction` delta logging. |
| `FT-RPT-01` | Analytics & Reports | Revenue excludes `REFUNDED` invoices (`analytics.ts` vs `billing.ts`) | **PASS** (Remediated) | Added `status: { not: "REFUNDED" }` to `getAnalyticsData()`. |
| `FT-FILE-01` | File Uploads | Reject disguised/oversized/unsafe uploads & path traversal (`upload.ts`, `lab.ts`) | **PASS** (Remediated) | Server-side magic bytes, MIME/extension allowlist, size limits, UUID storage keys, DB ownership check. |
| `FT-WA-01` | WhatsApp Center | Live Meta WhatsApp Cloud API delivery | **NOT IMPLEMENTED** (`v2` planned) | Intentionally deferred to v2; Demo Mode active when Meta credentials are unset. |
