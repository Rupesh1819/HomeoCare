# Compliance & Security Remediation Phase Report (`feat/compliance-privacy-security`)

> **Deployment Status:** **NO-GO FOR PRODUCTION.** Database migrations `0001` and `0002` remain **unexecuted** on staging and production pending explicit DBA/operator approval and verified backup/restore testing.

---

## 1. Phase A — P0 Security Defects Remediated

1. **Supabase MFA AAL2 Enforcement (No `aal1` Bypass):**
   - Added [lib/mfa-policy.ts](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/lib/mfa-policy.ts) with `isMfaStepUpRequired(currentLevel, nextLevel)` and `requiresPrivilegedMfaEnrollment(role)`.
   - Enforced AAL2 step-up verification in [lib/supabase/middleware.ts](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/lib/supabase/middleware.ts) via `supabase.auth.mfa.getAuthenticatorAssuranceLevel()`, redirecting partial `aal1` sessions with `nextLevel === "aal2"` to `/login?mfa=required`.
   - Enforced identical AAL2 checks server-side in [lib/auth.ts](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/lib/auth.ts) inside `getCurrentUser()` (protecting all `requireAuth()`, `requirePageRole()`, and `requirePermission()` Server Actions and Server Components), plus optional `REQUIRE_PRIVILEGED_MFA=true` enforcement for `SUPER_ADMIN`, `CLINIC_ADMIN`, and `DOCTOR`.
   - Added `getPendingMfaChallenge()` in [app/actions/auth.ts](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/app/actions/auth.ts) and `?mfa=required` auto-detection on [app/login/page.tsx](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/app/login/page.tsx) so step-up TOTP verification completes cleanly without bypassing MFA.

2. **WhatsApp Consent Enforcement & Zero Simulated Success:**
   - Added pure consent evaluator `assertWhatsAppConsent()` in [lib/whatsapp/consent.ts](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/lib/whatsapp/consent.ts) verifying `consentType === "WHATSAPP_COMMUNICATION"`, `status === "GRANTED"`, and absence of `withdrawnAt`.
   - Updated [app/actions/whatsapp.ts](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/app/actions/whatsapp.ts) to query the latest patient `ConsentRecord` immediately before dispatch when `isComplianceSchemaEnabled()` is active, block dispatch if compliance schema is un-migrated or consent is missing/withdrawn/declined, remove clinical diagnosis text from dispatch metadata, audit every outcome (`WHATSAPP_DISPATCH_BLOCKED`, `WHATSAPP_DISPATCHED`, `WHATSAPP_DISPATCH_FAILED`), and remove simulated delivery success in `sendTestMessage()`.
   - Replaced the simulated WhatsApp queue toast in [PrescriptionEditor.tsx](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/app/(dashboard)/prescriptions/PrescriptionEditor.tsx) with an honest instruction directing staff to verified WhatsApp template dispatch.

3. **Removal of Hardcoded Clinic & Clinician Identities:**
   - Created [lib/pdf-metadata.ts](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/lib/pdf-metadata.ts) (`sanitizeClinicDocumentMeta`, `MISSING_CLINIC_CONFIG`) returning verified DB metadata or explicit `"PENDING CLINIC INPUT"` / `"Clinic Identity Not Configured"` states — never substituting another clinic's or clinician's identity.
   - Updated [lib/pdf.ts](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/lib/pdf.ts), [PrescriptionEditor.tsx](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/app/(dashboard)/prescriptions/PrescriptionEditor.tsx), [prescriptions/page.tsx](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/app/(dashboard)/prescriptions/page.tsx), [PatientProfile.tsx](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/app/(dashboard)/patients/[id]/PatientProfile.tsx), [patients/[id]/page.tsx](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/app/(dashboard)/patients/[id]/page.tsx), [app/actions/patients.ts](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/app/actions/patients.ts), [billing/page.tsx](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/app/(dashboard)/billing/page.tsx), [InvoiceTable.tsx](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/components/billing/InvoiceTable.tsx), [Topbar.tsx](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/components/layout/Topbar.tsx), [Sidebar.tsx](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/components/layout/Sidebar.tsx), [app/login/page.tsx](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/app/login/page.tsx), [ReportsClient.tsx](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/app/(dashboard)/reports/ReportsClient.tsx), [InviteStaffDrawer.tsx](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/components/staff/InviteStaffDrawer.tsx), [StaffClient.tsx](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/app/(dashboard)/staff/StaffClient.tsx), and [lib/data.ts](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/lib/data.ts).

---

## 2. Phase B — Security Improvements Completed

1. **Shared Redis / Upstash Rate Limiting (`lib/rate-limit.ts`):**
   - Replaced the synchronous single-process map with async `checkRateLimit(scope, rawKey, maxRequests, windowMs, { failClosed })` in [lib/rate-limit.ts](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/lib/rate-limit.ts).
   - Uses SHA-256 `hashRateLimitKey()` so emails, IPs, or patient identifiers never appear in plaintext Redis keys.
   - Calls Upstash Redis REST `/pipeline` (`INCR`, `PEXPIRE NX`, `PTTL`) when `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` are set.
   - Fails closed (`allowed: false, backend: "fail-closed", unavailable: true`) on Upstash outage when `failClosed: true` (or in production without Redis when `FAIL_CLOSED_RATE_LIMIT=true`), and wired to [app/actions/auth.ts](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/app/actions/auth.ts), [app/actions/staff.ts](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/app/actions/staff.ts), and [app/actions/upload.ts](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/app/actions/upload.ts).

2. **Sensitive Read & Data Export Audit Logging:**
   - Added non-PHI list-read audit events (`PATIENT_LIST_VIEWED`, `APPOINTMENT_LIST_VIEWED`, `INVOICE_LIST_VIEWED`, `PRESCRIPTION_LIST_VIEWED`, `LAB_ORDER_LIST_VIEWED`) across [patients.ts](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/app/actions/patients.ts), [appointments.ts](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/app/actions/appointments.ts), [billing.ts](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/app/actions/billing.ts), [prescriptions.ts](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/app/actions/prescriptions.ts), and [lab.ts](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/app/actions/lab.ts).
   - Added `recordExportAudit()` in [app/actions/audit.ts](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/app/actions/audit.ts) with strict module-permission enforcement (`Patient`, `Invoice`, `Prescription`, `Treatment`, `LabOrder`, `MedicineBatch`, `AuditLog`) and wired PDF/Print/CSV export triggers in [PatientTable.tsx](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/components/patients/PatientTable.tsx), [InvoiceTable.tsx](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/components/billing/InvoiceTable.tsx), [TreatmentForm.tsx](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/components/treatments/TreatmentForm.tsx), [InventoryTable.tsx](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/components/inventory/InventoryTable.tsx), [PrescriptionEditor.tsx](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/app/(dashboard)/prescriptions/PrescriptionEditor.tsx), and [PatientProfile.tsx](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/app/(dashboard)/patients/[id]/PatientProfile.tsx).

3. **Content Security Policy Assessment (`next.config.mjs`):**
   - Updated [next.config.mjs](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/next.config.mjs) so `'unsafe-eval'` is included **only** when `NODE_ENV !== "production"` (development HMR), removing `'unsafe-eval'` from production builds.
   - `'unsafe-inline'` remains on `script-src` / `style-src` intentionally until a per-request CSP nonce middleware pipeline is implemented across Next.js App Router hydration scripts and inline `pdfmake`/SVG styles.

4. **Production Dependency Audit (`npm audit --omit=dev` -> `EXIT_AUDIT=1`, 7 advisories: 1 moderate, 6 high):**
   - **`next` (`<=16.3.0-preview.10` via nested `postcss <=8.5.22`) — 4 advisories:** `GHSA-qx2v-qp2m-jg93` (XSS in CSS stringify), `GHSA-6g55-p6wh-862q`, `GHSA-fxqj-rqcc-2cmp`, `GHSA-r28c-9q8g-f849` (sourceMappingURL path/file disclosure). *Staged Upgrade Plan:* upgrade `next` (`15.5.x` -> `16.5.1`) on a dedicated upgrade branch and verify App Router, Server Actions, Middleware, and `pdfmake` bundle compatibility.
   - **`zod` (`<4.6.6`) — 1 high advisory:** `GHSA-mrhx-c7xc-m3w5` (memory exhaustion on oversized constrained collections). *Staged Upgrade Plan:* upgrade to `zod@4.6.7` in a scheduled release after checking schema validation compatibility (`tests/compliance-security.test.ts`).
   - **`prisma` (`6.13.0-dev.1 - 7.10.0` via `@prisma/config` -> `deepmerge-ts <8.0.0`, `effect <=3.22.0`) — 2 high advisories:** `GHSA-ggr8-5vv4-36mx`, `GHSA-7589-6fvf-x4pw`. *Staged Upgrade Plan:* upgrade Prisma CLI/Client to `7.10.1` alongside `prisma.config.ts` migration, since `package.json#prisma` config is deprecated in Prisma 7.

---

## 3. Phase C & D Verification Summary

| Check | Outcome | Exit Code | Notes |
|---|---|---|---|
| `npx prisma validate` | **PASS** | `0` | Valid `prisma/schema.prisma` |
| `npm run typecheck` | **PASS** | `0` | `tsc --noEmit` clean after all edits |
| `npx tsx --test tests/*.test.ts` | **PASS (11/11)** | `0` | RBAC, flags, upload magic bytes, traversal, Zod schemas, hashed/Upstash-mock/fail-closed rate limit, MFA policy, WhatsApp consent/withdrawal, PDF/doc metadata isolation |
| `NEXT_DIST_DIR=.next-build npm run build` | **PASS** | `0` | Next.js `15.5.29` built all 20 dynamic routes + Middleware cleanly |
| `npm audit --omit=dev` | **FAIL (Expected)** | `1` | 7 prod advisories (`next`/`postcss`, `zod`, `prisma`), documented with staged major-upgrade plan |
| Live DB / Staging RLS & MFA E2E | **NOT RUN** | — | Blocked intentionally: `0001` & `0002` migrations must not run until staging/production approval |

### Migration Review Package (`docs/compliance/sql-migration-review-package.md`)
Updated [sql-migration-review-package.md](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/docs/compliance/sql-migration-review-package.md) with complete inline SQL for all 4 scripts (`0001/migration.sql`, `0001/rollback.sql`, `0002/migration.sql`, `0002/rollback.sql`), 22-vs-27-table reconciliation, 27-table RLS role matrix, `SECURITY DEFINER` verification, and pre-migration `pg_dump` / `pg_restore` safeguards.

---

## 4. Production Release Blockers (Before Any Go-Live)

1. Execute `pg_dump` backup + staging dry-run of migrations `0001` and `0002` and verify 27/27 RLS tables + `reports` private bucket isolation (`COMPLIANCE_DB_MIGRATED=true` only after DB verification).
2. Provision production `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` and enable `FAIL_CLOSED_RATE_LIMIT=true`.
3. Decide and set `REQUIRE_PRIVILEGED_MFA=true` once privileged staff (`SUPER_ADMIN`, `CLINIC_ADMIN`, `DOCTOR`) enroll TOTP factors.
4. Populate verified clinic registration, GSTIN, branch address, operating hours, grievance officer details, and per-doctor council registration numbers in Clinic Settings & Staff profiles.
5. Schedule staged major dependency upgrades (`next@16.5.1`, `zod@4.6.7`, `prisma@7.10.1`) on a dedicated dependency branch.
