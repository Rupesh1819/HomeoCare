# Data Breach & Security Incident Response Policy

> **Status:** **DRAFT — REQUIRES CLINIC OWNER, TECHNICAL LEAD & LEGAL APPROVAL**

## 1. Incident Roles & Escalation
- **Clinic Incident Lead / Point of Contact:** `[NAME, PHONE, EMAIL — PENDING CLINIC INPUT]`
- **Technical Response Lead (Developer):** `[NAME, PHONE, EMAIL — PENDING INPUT]`
- **Legal Counsel:** `[COUNSEL CONTACT — PENDING CLINIC INPUT]`

## 2. Statutory Timelines (India)
1. **CERT-In Directions, 2022:** Report specified cybersecurity incidents to CERT-In (`incident@cert-in.org.in`) **within 6 hours** of noticing or being brought aware of the incident, where legally applicable.
2. **DPDP Act, 2023 (Effective May 13, 2027 per Nov 2025 Rules schedule):** Notify the Data Protection Board of India (DPBI) and affected Data Principals upon personal data breaches in prescribed manner.
3. **Developer SLA to Clinic:** Immediately alert Clinic Incident Lead upon detection of unauthorized access, credential leak, ransomware, or abnormal export.

## 3. Response Steps
1. **Contain:** Revoke compromised Supabase user/sessions, rotate API/service keys immediately, block abusive IPs at proxy/WAF, disable affected accounts (`isActive = false`).
2. **Preserve Evidence:** Export `AuditLog` entries (protected by `trg_auditlog_immutable` trigger) + Supabase Auth logs + server timestamps (`UTC` / NTP synchronized). Do **not** overwrite forensic logs.
3. **Notify:** Clinic Lead + Legal Counsel assess whether CERT-In (6-hour window) and/or affected patients must be notified.
4. **Remediate & Document:** Patch root cause, perform isolated verification, record post-incident report.
