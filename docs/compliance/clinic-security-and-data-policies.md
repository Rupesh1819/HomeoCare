# Clinic Security, Retention, Breach & Data Governance Policies — Bhagwati Clinic

> **Status:** **TECHNICAL CONTROLS ACTIVE (`0000`–`0003`) — CLINIC GOVERNANCE & LEGAL APPROVALS PENDING**

---

## 1. Information Security Policy
- **Least-Privilege Access:** Individual authenticated staff accounts mapped to `SUPER_ADMIN`, `CLINIC_ADMIN`, `DOCTOR`, `RECEPTIONIST`, `ACCOUNTANT`, `LAB_TECHNICIAN`, or `PHARMACIST`. `PATIENT` and `isActive = false` accounts are blocked from staff routes and Server Actions.
- **MFA Enforcement:** Privileged clinical/admin roles (`SUPER_ADMIN`, `CLINIC_ADMIN`, `DOCTOR`) enforce Supabase TOTP MFA (`AAL2`) by default when `NODE_ENV === "production"` (`lib/mfa-policy.ts`, `/mfa-enroll`).
- **Transport & Browser Hardening:** Enforces HTTPS/HSTS (`max-age=63072000; includeSubDomains`), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, and per-request cryptographic CSP `script-src` nonces with `'strict-dynamic'` (`lib/csp.ts`, `lib/supabase/middleware.ts`).
- **Distributed Rate Limiting:** Atomic Redis Lua `EVAL` sliding-window rate limits via shared Upstash Redis with strict environment key prefix isolation (`RATE_LIMIT_KEY_PREFIX="prod"` vs `"stg"`).
- **Storage & Exports:** Private `reports` bucket (`10 MB`, magic-byte + MIME + extension checks, UUID object paths, 300s signed URLs after DB ownership check); `public-assets` bucket restricted (`2 MB`, `png`/`jpeg`/`webp`, SVG blocked); CSV exports neutralize formula prefixes (`=`, `+`, `-`, `@`, `\t`, `\r`).
- **Immutable Audit Trail:** Security, clinical access/amendment, report view/download, privacy consent/rights, billing payment, and staff privilege changes write to `AuditLog` protected by PostgreSQL append-only triggers.

---

## 2. Data Retention & Deletion Policy
Clinical records, prescriptions, diagnostic reports, consent proofs, and tax invoices **must never be silently deleted** on informal requests without statutory retention verification.

| Category | DB / Storage Target | Current Value | Legal / Regulatory Notes |
|---|---|---|---|
| `PATIENT_PROFILE` | `Patient` | `PENDING CLINIC INPUT` | DPDP purpose limitation once care concludes |
| `MEDICAL_RECORDS` | `Treatment`, `Vitals`, `ClinicalAmendment` | `PENDING CLINIC INPUT` | Maharashtra / NMC / NCH OPD retention guidelines |
| `PRESCRIPTIONS` | `Prescription`, `PrescriptionItem` | `PENDING CLINIC INPUT` | Practitioner dispensing & prescription rules |
| `LAB_REPORTS` | `LabOrder`, `MedicalReport`, Storage `reports` | `PENDING CLINIC INPUT` | Diagnostic continuity & accountability |
| `INVOICES` & `PAYMENTS` | `Invoice`, `Payment` | `PENDING CLINIC INPUT` | Income Tax Act & GST accounting (`6–8 years` typical; CA to confirm) |
| `AUDIT_LOGS` | `AuditLog` | `180 Days Baseline (TO BE VERIFIED)` | CERT-In Directions, 2022 rolling 180-day log baseline |
| `CONSENT_RECORDS` | `ConsentRecord` | `PENDING CLINIC INPUT` | Proof of valid consent / withdrawal across claim period |
| `TEMP_FILES` | Transient buffers / exports | `Immediate / Short-lived` | Minimize unencrypted local/temp files |

**Erasure Procedure:** Stop optional WhatsApp/SMS communications immediately on `ERASURE` / `WITHDRAWAL` request -> check approved `RetentionPolicy` -> if statutory/clinical retention applies, record `REJECTED_RETENTION_REQUIRED` with `retentionCheckNote` -> purge/anonymize non-mandated records only after retention expiry with audit logging.

---

## 3. Data Breach & Security Incident Response Policy
- **Roles:** Clinic Incident Lead (`PENDING CLINIC INPUT`), Technical Response Lead (`PENDING INPUT`), Legal Counsel (`PENDING CLINIC INPUT`).
- **Statutory Windows:** Assess **CERT-In 6-hour reporting** window (`incident@cert-in.org.in`) where applicable, and **DPDP Act / DPBI & patient breach notifications** (substantive obligations effective May 13, 2027).
- **Procedure:** Contain (revoke sessions, rotate service/Upstash keys, disable compromised `User.isActive`, block abusive IPs) -> Preserve immutable `AuditLog` & Auth logs -> Assess legal notifications -> Remediate & verify in isolated staging first.

---

## 4. Backup & Disaster Recovery Policy
- **Verified Pre-Migration Baseline:** Production `pg_dump` (`72,847` bytes, SHA-256 `681292CBF85B98AA1911F441E1D7A18367C0862AA93802FF685D27B18CCE340E`, ACL-protected local backup) passed isolated PostgreSQL 17 `pg_restore` parity (`EXIT_BKP_RESTORE=0`) + `public-assets` bucket check (`0` objects, `EXIT_STOR_BKP=0`).
- **Open Operational Decisions:** Confirm Supabase subscription tier / managed PITR / RPO / RTO (production `mtfoprotmjalnufevkkq` noted on Free tier without built-in PITR), `reports` bucket object backup schedule (`pg_dump` excludes Storage files), and `180-day` log archival.
- **Rules:** Always capture `pg_dump` + Storage manifest before migrations; never restore live patient data into staging; run restore drills on isolated scratch instances only.

---

## 5. Database & Storage Security Architecture
- **Zero `anon` Exposure:** All `public` table/sequence privileges revoked from `anon`; `public._prisma_migrations` protected under RLS with `PUBLIC`, `anon`, and `authenticated` privileges revoked.
- **RLS Isolation (`28/28` `public` tables, `61` policies):** Helper functions (`current_staff_record`, `is_active_staff`, `current_staff_clinic_id`, `has_staff_role`) reside inside non-PostgREST-exposed schema `internal_rls` (`0` clinic helpers in `public`; `anon` RPC blocked).
- **Immutability & Referential Integrity:** `LabOrder` foreign keys use `ON DELETE RESTRICT`; append-only triggers (`trg_auditlog_immutable`, `trg_payment_immutable`, `trg_stocktx_immutable`) block `UPDATE`/`DELETE` via `public.prevent_immutable_row_mutation()` (`search_path=""`).

---

## 6. Patient Consent Specification (DPDP & Clinical)
- Zero pre-checked consent checkboxes (`AddPatientDrawer` initializes all to `false`).
- Unbundled `ConsentRecord` types: `DATA_PROCESSING`, `MEDICAL_TREATMENT`, `WHATSAPP_COMMUNICATION`, `SMS_COMMUNICATION`, and dormant `TELEMEDICINE_VIDEO` / `AI_ASSISTANCE`.
- Supports guardian metadata (`guardianName`, `guardianRelation`), stamps `noticeVersion`, `legalBasis`, `collectionMethod`, `recordedByUserId`, UTC timestamps, and `AuditLog` entries. `assertWhatsAppConsent()` strictly requires active `GRANTED` status with `withdrawnAt == null`.

---

## 7. Third-Party Vendor & Sub-Processor Register

| Vendor / Service | Purpose | Data Handled | Compliance / Region Notes |
|---|---|---|---|
| **Supabase** (PostgreSQL, Auth, Storage) | Primary DB, Auth (`TOTP` MFA), private `reports` Storage | Demographics, EMR, labs, billing, audit logs | `aws-1-ap-south-1` (`mtfoprotmjalnufevkkq`); DPA & backup/PITR plan `TO BE VERIFIED` |
| **Upstash Redis** (`handy-fawn-249721.upstash.io`) | Distributed rate limiting (`clinic:rl:prod:...` vs `stg`) | Hashed rate-limit counters only (no patient PHI) | TLS REST `EVAL`; shared across env via disjoint prefixes |
| **Application Hosting Provider** (`TO BE VERIFIED`) | Hosts Next.js SSR, Middleware CSP & Server Actions | Request routing & session cookies | Confirm Mumbai/India region (`bom1`) where available |
| **Google Fonts** | `Inter`, `Manrope`, `JetBrains Mono` typography | Client IP/User-Agent only (no PHI) | Allowed in CSP `style-src` / `font-src` |
| **WhatsApp Cloud API / SMS / Payments / AI** | Deferred v2 / disabled v1 | Inactive (`false` / empty credentials) | Blocked cleanly until legal/regulatory sign-offs |
