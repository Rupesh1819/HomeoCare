# Security Hardening Report — Application & Infrastructure

> **Scope:** Application & infrastructure controls implemented on branch `feat/compliance-privacy-security`.  
> **Note:** Database RLS (`Migration 0002`) & schema updates (`Migration 0001`) are prepared as reviewed SQL files and remain **pending execution approval**.

## 1. Controls Implemented in Application Code
1. **Centralized RBAC (`lib/permissions.ts`):** All 19 Server Action modules authenticate sessions and enforce explicit `Permission` grants per role (`PATIENT` role hard-blocked; `CLINIC_ADMIN` blocked from modifying `SUPER_ADMIN`).
2. **Authentication & MFA (`app/actions/auth.ts`, `app/login/page.tsx`, `SettingsClient.tsx`):**
   - Disabled production demo-mode auto-login (`lib/auth.ts`, `lib/supabase/middleware.ts`).
   - Added TOTP MFA enrollment, QR setup, verification, unenrollment, and AAL2 login challenge.
   - Added sliding-window rate limiting (`lib/rate-limit.ts`) on login (`5` failures / `15m`) and password reset (`3` / `15m`).
3. **Browser & HTTP Headers (`next.config.mjs`):** Added `Content-Security-Policy` (`frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`), `Strict-Transport-Security`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, and `X-DNS-Prefetch-Control: off`.
   - *Limitation:* Current CSP permits `'unsafe-inline'` for Next.js App Router hydration compatibility; nonce-based strict CSP recommended as follow-up.
4. **Storage & File Validation (`lib/upload-security.ts`, `app/actions/upload.ts`, `app/actions/lab.ts`):** Magic-byte inspection, extension/MIME checks, size caps (`10 MB` reports, `2 MB` logos, SVG disabled), UUID paths preventing traversal, signed URL `300s` TTL with clinic+record ownership check, rate limit on uploads.
5. **Audit Trail (`lib/audit.ts`, `app/actions/*`):** Captures `ipAddress` (`x-forwarded-for`/`x-real-ip`) and `userAgent`, logs login success/failure/rate-limit, logout, MFA events, password reset requests, patient record views, clinical/prescription amendments, report views/downloads, privacy consents, payments, refunds, and staff privilege changes.
   - *CERT-In Residency Limitation:* Application logs live in PostgreSQL (`AuditLog`) & hosting stdout; rolling `180-day` Indian-jurisdiction retention and NTP verification depend on `TO BE VERIFIED` Supabase/host region & archival configuration.
6. **Transactions, Validation & Clinical Safety:** Serializable payment & slot booking transactions, duplicate patient guard, Zod allowlists eliminating mass assignment, expired medicine dispense block, disabled `VIDEO` scheduling, dynamic prescription headers, and CSV formula sanitization (`lib/csv.ts`).

## 2. Dependency Security (`npm audit`)
- Non-breaking patches applied (`next@15.5.29`, `sharp@0.35.6`, etc.) -> **`0` Critical advisories remain**.
- Remaining `7` advisories (`1` Moderate, `6` High) require semver-major upgrades (`next@16.5.1`, `prisma@7.10.1`, `zod@4.6.7`), documented for planned maintenance upgrade.
