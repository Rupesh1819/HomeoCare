# Data Retention & Deletion Policy

> **Status:** **DRAFT — REQUIRES CLINIC OWNER & INDIAN LEGAL/TAX COUNSEL APPROVAL**

## 1. Policy Principle
Clinical medical records, prescriptions, diagnostic reports, consent proofs, and financial tax invoices **must never be silently deleted** upon an informal staff click or raw patient erasure request without statutory retention verification.

## 2. Configurable Retention Categories (Clinic Input Pending)

| Category | DB Target | Current Value | Legal / Regulatory Considerations | Clinic Approval |
|---|---|---|---|---|
| `PATIENT_PROFILE` | `Patient` | `PENDING CLINIC INPUT` | DPDP purpose limitation once care concludes | `approvedByClinic = false` |
| `MEDICAL_RECORDS` | `Treatment`, `Vitals`, `ClinicalAmendment` | `PENDING CLINIC INPUT` | Maharashtra / NMC / NCH practitioner guidelines (counsel to confirm OPD retention period) | `approvedByClinic = false` |
| `PRESCRIPTIONS` | `Prescription`, `PrescriptionItem` | `PENDING CLINIC INPUT` | Practitioner drug dispensing & medical records rules | `approvedByClinic = false` |
| `LAB_REPORTS` | `LabOrder`, `MedicalReport` + Storage `reports` | `PENDING CLINIC INPUT` | Continuity of care & diagnostic accountability | `approvedByClinic = false` |
| `INVOICES` & `PAYMENTS` | `Invoice`, `Payment` | `PENDING CLINIC INPUT` | Indian Income Tax Act & GST accounting retention (`6–8 years` typical; confirm with CA) | `approvedByClinic = false` |
| `AUDIT_LOGS` | `AuditLog` | `180 Days Baseline (TO BE VERIFIED)` | CERT-In Directions, 2022 rolling 180-day log baseline | `approvedByClinic = false` |
| `CONSENT_RECORDS` | `ConsentRecord` | `PENDING CLINIC INPUT` | Proof of valid consent / withdrawal across claim period | `approvedByClinic = false` |
| `TEMP_FILES` | Transient buffers / client downloads | `Immediate / Short-lived` | Minimize unencrypted local/temp copies | `approvedByClinic = false` |

## 3. Erasure Request Handling Procedure
1. Patient/Guardian submits an `ERASURE` request in `/privacy` (`PatientRightsRequest`).
2. Staff stops optional communications immediately by withdrawing `WHATSAPP_COMMUNICATION` / `SMS_COMMUNICATION` consents.
3. Clinic Owner / Admin checks approved `RetentionPolicy` for clinical/financial records:
   - If active clinical care or statutory retention applies -> record `REJECTED_RETENTION_REQUIRED` with `retentionCheckNote`.
   - Once retention period expires -> execute controlled archival/anonymization with audit trail.
