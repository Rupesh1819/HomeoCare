# Developer & Clinic Responsibility Matrix

> **Status:** **DRAFT — FOR CLINIC OWNER & LEGAL APPROVAL**  
> **Scope:** Single-clinic custom software deployment in Maharashtra, India (Bhagwati Clinic operates and owns the practice; Developer provides development, security engineering, maintenance, and technical support).

## 1. Governance Roles
- **Data Fiduciary / Clinic Controller:** **Bhagwati Clinic** (Clinic Owner / Practicing Doctor)
- **Technical Developer / Data Processor (Support):** **Software Developer**
- **Sub-Processors (Infrastructure):** Supabase (PostgreSQL Database, Auth, Storage), Upstash Redis (Rate Limiting) & Hosting Platform (documented in `clinic-security-and-data-policies.md`)

## 2. Responsibility Allocation Table

| Domain / Duty | Clinic Responsibility (Owner / Doctor) | Developer Responsibility (Engineering / Support) | Verification Artifact |
|---|---|---|---|
| **Purpose & Lawful Basis** | Determines why patient data is collected (treatment, billing, statutory records) and approves lawful bases & privacy notice text. | Implements UI to display approved Privacy Notice and record granular consent choices without pre-checked boxes. | `patient-privacy-policy-draft.md`, `ConsentRecord` |
| **Patient Data Control** | Owns all patient records, enters/verifies clinical data, decides corrections/erasure approvals within retention rules. | Must **never** access live patient data unnecessarily, export it for personal use, or train AI/models on it. Uses synthetic data only for testing. | Access rules, `AuditLog`, developer NDA/DPA |
| **Medical & Clinic Licensing** | Holds and renews Maharashtra medical registration (`MCH`/`NMC`), clinic/nursing home registration, Drug Rule 123 compliance, and MPCB BMW authorization. | Ensures software accurately displays verified registration numbers and never falsely implies licensing or certification. | Doctor registration number, Settings records |
| **Staff Accounts & Permissions** | Approves which clinic staff receive accounts, assigns least-privilege roles, promptly revokes departed staff. | Enforces server-side RBAC, Supabase RLS, session management, MFA capability, and prevents privilege escalation. | `lib/permissions.ts`, DB RLS policies |
| **Data Retention & Deletion** | Approves statutory & clinical retention schedules for records, prescriptions, labs, and financial invoices. | Implements retention metadata, protects clinical/financial records from silent deletion, supports compliant erasure workflow. | `clinic-security-and-data-policies.md`, DB constraints |
| **Security Safeguards & Headers** | Protects physical clinic devices, strong passwords/MFA tokens, and offline printed backups. | Maintains HTTPS, CSP/security headers, input validation, storage private buckets, magic-byte checks, and dependency patching. | `clinic-security-and-data-policies.md` |
| **Audit Logging** | Reviews audit reports for anomalous staff behavior. | Captures authentication, clinical access/amendment, file upload/download, billing, consent, and RBAC events securely with rolling retention support. | `AuditLog` table, `lib/audit.ts` |
| **Backup & Disaster Recovery** | Approves Recovery Time Objective (RTO) / Recovery Point Objective (RPO) and backup storage custody. | Configures automated/encrypted backup procedures, verifies Supabase plan capabilities, conducts isolated test restores. | `clinic-security-and-data-policies.md` |
| **Security Incidents & Breaches** | Makes statutory breach notifications to CERT-In / DPBI / affected patients (with legal counsel). | Detects/investigates security incidents immediately, preserves forensic logs, notifies Clinic immediately on discovery to support 6-hour CERT-In readiness. | `clinic-security-and-data-policies.md` |
