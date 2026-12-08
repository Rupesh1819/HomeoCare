# Patient Consent Specification — Granular DPDP & Clinical Architecture

> **Status:** **SPECIFICATION & IMPLEMENTATION DESIGN (Code ready behind `COMPLIANCE_DB_MIGRATED`)**

## 1. Consent Principles Implemented
- **No Pre-Checked Consent Checkboxes:** `AddPatientDrawer` initializes all consent checkboxes to `false`.
- **Unbundled Separate Records (`ConsentRecord` table):**
  1. `DATA_PROCESSING`: Acknowledgment of Versioned Privacy Notice.
  2. `MEDICAL_TREATMENT`: Consent for clinical evaluation, prescriptions & EMR maintenance (legal basis recorded separately from marketing).
  3. `WHATSAPP_COMMUNICATION`: Strictly optional appointment/follow-up reminders.
  4. `SMS_COMMUNICATION`: Strictly optional SMS reminders.
  5. `TELEMEDICINE_VIDEO` / `AI_ASSISTANCE`: Dormant until future v2 compliance features are built.
- **Minor / Incapacitated Support:** Captures optional `guardianName` and `guardianRelation` fields.
- **Audit & Withdrawal:** Every grant, decline, and withdrawal stamps `noticeVersion`, `legalBasis`, `collectionMethod`, `recordedByUserId`, and UTC timestamp (`grantedAt` / `withdrawnAt`), generating an `AuditLog` event.

## 2. Lawful Basis Distinction
Clinical recordkeeping for active diagnosis/treatment, statutory billing/tax retention, and patient safety emergencies may rely on clinical care necessity / legal obligation rather than marketing consent alone — clinic and legal counsel must approve the final legal basis mapping per purpose.
