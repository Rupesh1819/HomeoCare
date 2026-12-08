# Data Processing Agreement (DPA) — India DPDP Framework

> **Status:** **DRAFT — REQUIRES INDIAN PRIVACY LAWYER REVIEW BEFORE EXECUTION**  
> **Jurisdiction:** Maharashtra, India

## 1. Roles Under DPDP Act, 2023 & Transition (IT Act Sec. 43A / SPDI Rules, 2011)
- **Data Fiduciary:** `[CLINIC LEGAL NAME — PENDING CLINIC INPUT]`
- **Data Processor (Technical Development & Maintenance):** `[DEVELOPER NAME — PENDING INPUT]`

## 2. Processing Instructions & Restrictions
1. Developer processes Personal Data / Sensitive Personal Health Data **exclusively on documented instructions** of the Clinic for software maintenance, bug resolution, and backup support.
2. Developer shall **not**:
   - Use patient data for secondary commercial purposes, marketing, profiling, or AI/ML model training.
   - Access live patient records except where expressly authorized by the Clinic for a specific support ticket (and logged cleanly).
   - Disclose credentials or data to unauthorized third parties.

## 3. Security Measures
- TLS encryption in transit, private Storage bucket (`reports`) with signed URL access, RBAC (`lib/permissions.ts`), PostgreSQL Row Level Security (pending Migration 0002 approval), immutable `AuditLog`, input validation, and dependency security maintenance.

## 4. Sub-Processors
- Infrastructure providers (Supabase PostgreSQL / Auth / Storage, Upstash Redis, hosting provider) are documented in [clinic-security-and-data-policies.md](./clinic-security-and-data-policies.md) (`TO BE VERIFIED` region/DPA status).

## 5. Breach Notification Cooperation & Data Return
- Developer must notify the Clinic immediately upon becoming aware of any unauthorized access or personal data breach affecting the Clinic environment, preserving system logs to support Clinic's assessment and statutory reporting (DPBI & CERT-In 6-hour timelines where applicable).
- Upon termination, Developer ceases support access and deletes any authorized support artifacts.
