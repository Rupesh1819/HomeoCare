# Information Security Policy — Bhagwati Clinic System

> **Status:** **DRAFT — REQUIRES CLINIC OWNER & SECURITY OFFICER APPROVAL**

## 1. Access & Authentication
- Every clinic staff user holds an individual authenticated account mapped to one least-privilege role (`SUPER_ADMIN`, `CLINIC_ADMIN`, `DOCTOR`, `RECEPTIONIST`, `ACCOUNTANT`, `LAB_TECHNICIAN`, `PHARMACIST`). Shared credentials are prohibited.
- `USER` accounts with role `PATIENT` or `isActive = false` are blocked from staff routes and Server Actions.
- TOTP Multi-Factor Authentication (`MFA`) is integrated via Supabase Auth and recommended for all `SUPER_ADMIN`, `CLINIC_ADMIN`, and `DOCTOR` accounts.
- Staff accounts must use strong passwords (`>= 8` characters minimum enforced on invite).

## 2. Network, Browser & Application Security
- All production traffic uses HTTPS with HSTS (`max-age=63072000; includeSubDomains`).
- HTTP security headers (`Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `X-DNS-Prefetch-Control: off`) enforced in `next.config.mjs`.
- Authentication & upload routes apply sliding-window rate limits.

## 3. Data & Storage Controls
- Patient medical files reside strictly in a private bucket (`reports`) with magic-byte + MIME + extension validation, size caps (`10 MB`), UUID object paths, and short-lived signed URLs (`300s`) after DB ownership verification.
- Sensitive exports neutralize CSV formula prefixes (`=`, `+`, `-`, `@`, `\t`, `\r`).

## 4. Audit Logging & Monitoring
- Security (`LOGIN_SUCCESS`, `LOGIN_FAILED`, `LOGIN_RATE_LIMITED`, `LOGOUT`, `MFA_*`), clinical (`PATIENT_RECORD_VIEWED`, `CLINICAL_RECORD_AMENDED`, `PRESCRIPTION_AMENDED`), document (`REPORT_VIEWED`, `REPORT_DOWNLOADED`), privacy (`CONSENT_*`, `PATIENT_RIGHTS_*`), billing (`PAYMENT_RECORDED`, `INVOICE_REFUNDED`), and staff privilege events log to immutable `AuditLog` (`ipAddress` + `userAgent` captured).
