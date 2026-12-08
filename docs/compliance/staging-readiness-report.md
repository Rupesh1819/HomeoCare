# Pre-Staging Security & Migration Readiness Report (`feat/compliance-privacy-security`)

> **Staging Migration Recommendation:** **CONDITIONAL GO FOR ISOLATED STAGING ONLY** (prerequisites below must be provisioned before executing SQL in staging).  
> **Production Deployment Status:** **STRICTLY NO-GO** until staging RLS, Storage, MFA, and consent tests pass against live Supabase/PostgreSQL and dependency upgrades are scheduled.

---

## 1. Final Verification of Security Controls

### A. Fail-Closed WhatsApp Consent ([app/actions/whatsapp.ts](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/app/actions/whatsapp.ts), [lib/whatsapp/consent.ts](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/lib/whatsapp/consent.ts), [lib/whatsapp/send.ts](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/lib/whatsapp/send.ts))
- Missing (`null`), `DECLINED`, or mismatched `consentType` records fail `assertWhatsAppConsent()`.
- `WITHDRAWN` status or non-null `withdrawnAt` timestamp blocks dispatch even if `status` was not flipped.
- Consent DB query errors are caught in `sendFollowUpWhatsApp()`, audited as `WHATSAPP_DISPATCH_BLOCKED` (`reason: "Consent lookup error (fail-closed)"`, zero medical data), and return `{ success: false, blocked: true }`.
- Disabled compliance schema (`COMPLIANCE_DB_MIGRATED` not `"true"`) blocks `sendFollowUpWhatsApp()` in all environments and blocks `sendTestMessage()` in `NODE_ENV === "production"`.
- No background WhatsApp queue worker exists in this repository; `Notification` rows created on consent failure use `status: "CANCELLED_NO_CONSENT"`, and any future queue processor must re-check `assertWhatsAppConsent()` immediately prior to `sendWhatsAppMessage()`.
- `sendWhatsAppMessage()` in [lib/whatsapp/send.ts](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/lib/whatsapp/send.ts) now fails closed (`success: false`) when credentials are missing instead of returning simulated `success: true`.

### B. Privileged MFA Enforcement ([lib/mfa-policy.ts](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/lib/mfa-policy.ts), [lib/auth.ts](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/lib/auth.ts), [lib/supabase/middleware.ts](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/lib/supabase/middleware.ts), [app/actions/auth.ts](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/app/actions/auth.ts))
- In `NODE_ENV === "production"`, `requiresPrivilegedMfaEnrollment()` defaults to **`true`** for `SUPER_ADMIN`, `CLINIC_ADMIN`, and `DOCTOR` even if `REQUIRE_PRIVILEGED_MFA` env var is omitted (only disabled if explicitly `"false"`).
- `getCurrentUser()` (guarding all `requireAuth()`, `requirePageRole()`, and `requirePermission()` Server Actions/pages) rejects `aal1` sessions when `nextLevel === "aal2"`, rejects privileged roles without `aal2` in production, and **fails closed** (`return null`) if `getAuthenticatorAssuranceLevel()` errors or returns empty data.
- Edge middleware (`updateSession()`) redirects enrolled `aal1` users (or AAL-lookup errors) to `/login?mfa=required`.
- `verifyLoginMfa()` calls `supabase.auth.mfa.challengeAndVerify({ factorId, code })`, upgrading the Supabase auth session cookies from `aal1` to `aal2`.

### C. Distributed Rate Limiting ([lib/rate-limit.ts](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/lib/rate-limit.ts))
- **Zero in-memory production fallback:** When `NODE_ENV === "production"`, missing Upstash credentials or Upstash HTTP/network errors return `{ allowed: false, backend: "fail-closed", unavailable: true }`.
- Identifiers are SHA-256 hashed via `hashRateLimitKey(scope, rawKey)` (`clinic:rl:<scope>:<32-hex>`); no emails, mobile numbers, or patient medical data are written to Redis keys.
- Atomic Upstash REST `/pipeline` (`INCR`, `PEXPIRE NX`, `PTTL`) prevents race-condition bypasses under concurrent requests.
- Sensitive callers:
  - `login`: `5` attempts / `15 min` per `clientKey:email` (`failClosed: true`)
  - `mfa`: `8` attempts / `10 min` per `clientKey` (`failClosed: true`)
  - `reset`: `3` attempts / `15 min` per `clientKey:email` (`failClosed: true`)
  - `inviteStaff`: `10` requests / `15 min` per `userId` (`failClosed: true`)
  - `uploadReport`: `30` requests / `10 min` per `userId` (`failClosed: true`)

---

## 2. Dependency Audit Summary (`npm audit --omit=dev`)

Total: **7 production advisories** (`1 moderate`, `6 high`, `0 critical`).

| Package & Dependency Path | Severity | Advisories | Patched Version | Compatibility Risk | Recommended Sequence |
|---|---|---|---|---|---|
| `next` -> `postcss <=8.5.22` | High (`postcss`) / Mod (`next`) | `GHSA-qx2v-qp2m-jg93`, `GHSA-6g55-p6wh-862q`, `GHSA-fxqj-rqcc-2cmp`, `GHSA-r28c-9q8g-f849` | `next@16.5.1` | Major Next.js 15 -> 16 jump (`async` request APIs, Edge middleware, webpack/Turbopack & `pdfmake` bundle) | Step 2: Upgrade on dedicated branch after staging smoke tests |
| `zod` (`^3.24.0`) | High | `GHSA-mrhx-c7xc-m3w5` (`<4.6.6` collection DoS) | `zod@4.6.7` | Major Zod v3 -> v4 API/error-map changes across `lib/validation.ts` | Step 1: Upgrade & verify all Zod schemas + `compliance-security.test.ts` |
| `prisma` -> `@prisma/config` -> `deepmerge-ts <8.0.0`, `effect <=3.22.0` | High | `GHSA-ggr8-5vv4-36mx`, `GHSA-7589-6fvf-x4pw` | `prisma@7.10.1` | Major Prisma 6 -> 7 jump (`prisma.config.ts` migration, `@prisma/client` sync) | Step 3: Upgrade `@prisma/client` & `prisma` together in staging |

---

## 3. Required Staging Configuration

### Environment Variables
- `DATABASE_URL` & `DIRECT_URL` — isolated staging PostgreSQL connection strings (never production).
- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` — staging Supabase project.
- `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` — staging Upstash Redis database (TLS enabled).
- `COMPLIANCE_DB_MIGRATED="false"` initially; set `"true"` **only after** Migrations `0001` & `0002` succeed and pass table/trigger verification.
- `REQUIRE_PRIVILEGED_MFA="true"` (defaults to enforced in production).
- `ALLOW_VIDEO_CONSULTATION="false"`, `ENABLE_AI_CLINICAL="false"`, `ENABLE_ONLINE_PAYMENTS="false"`.
- `WHATSAPP_ACCESS_TOKEN` & `WHATSAPP_PHONE_NUMBER_ID` — leave unset on initial staging unless testing Meta sandbox test numbers.

### Upstash & Supabase Settings
- **Upstash:** Enable TLS-only REST access; verify `checkRateLimit` returns `backend: "upstash-redis"` in staging.
- **Supabase Auth:** Enable TOTP MFA; configure staging Site URL + Redirect URLs; ensure `auth.users` IDs link to `public."User"."authUserId"`; disable public self-signup if staff are admin-invited only.

### Synthetic Test Data (Zero Real PHI)
- Primary staging `Clinic` + `Branch` (`Clinic`, `Branch`), plus secondary negative-test `Clinic` row for cross-clinic isolation testing.
- One active `User` per role (`SUPER_ADMIN`, `CLINIC_ADMIN`, `DOCTOR`, `RECEPTIONIST`, `ACCOUNTANT`, `LAB_TECHNICIAN`, `PHARMACIST`), one `PATIENT` user, and one inactive (`isActive = false`) user.
- Synthetic patients covering `WHATSAPP_COMMUNICATION`: (1) `GRANTED`, (2) `WITHDRAWN`, (3) `DECLINED`, and (4) missing consent.

---

## 4. Backup, Migration Sequence & Rollback Limitations

1. **Pre-Migration Backup:**
   ```bash
   pg_dump "$STAGING_DATABASE_URL" --schema=public --format=custom --file="staging_pre_0001.dump"
   ```
   Verify restore into a scratch DB (`pg_restore --clean --if-exists`) and inventory existing `public-assets` Storage objects.
2. **Migration Execution Order:**
   1. Run `prisma/migrations/20261208000001_compliance_schema_and_audit/migration.sql` (adds 5 compliance tables, clinic/clinical columns, `RESTRICT` FKs, append-only triggers).
   2. Run `prisma/migrations/20261208000002_supabase_rls_and_storage/migration.sql` (revokes `anon` grants, creates `SECURITY DEFINER` helpers owned by `postgres`, enables RLS across all 27 tables, provisions private `reports` bucket).
   3. Verify `SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname = 'public'` returns `true` for all 27 tables.
   4. Set `COMPLIANCE_DB_MIGRATED="true"` in staging and run `npm run auth:seed` / synthetic tests.
3. **Rollback Limitations:**
   - `0002/rollback.sql` disables RLS on all 27 tables without deleting data — **post-rollback PostgREST access becomes unrestricted unless network-firewalled**.
   - `0001/rollback.sql` **drops** `ClinicalAmendment`, `PrivacyNotice`, `ConsentRecord`, `PatientRightsRequest`, and `RetentionPolicy` — **never execute after live consent or rights records are created without exporting those tables first**.

---

## 5. Staging Verification Test Plans (Not Yet Executed)

### Role-Based RLS Matrix Test Plan (Live Staging Supabase)
Test direct PostgREST (`supabase` JS client with user JWT / `anon` key) for each role:
- `anon` & `PATIENT`: verify `0` rows / `401`/`403` on all 27 tables.
- Cross-clinic staff JWT: verify `0` rows on `Patient`, `Appointment`, `Treatment`, `Prescription`, `Invoice`, `ConsentRecord`, `AuditLog`.
- Least-privilege checks: `PHARMACIST` denied `Treatment`/`Invoice`/`AuditLog`; `LAB_TECHNICIAN` denied `Invoice`/`Treatment`/`InventoryItem`; `ACCOUNTANT` denied `Treatment`/`ConsentRecord`; `DOCTOR` denied `AuditLog` `SELECT` and `Backup`; `CLINIC_ADMIN` denied reading/promoting `SUPER_ADMIN`; `Payment`/`AuditLog`/`StockTransaction` reject `UPDATE`/`DELETE` via triggers.

### Storage Isolation Test Plan (`reports` & `public-assets`)
- Verify `reports` bucket has `public = false`, `file_size_limit = 10485760`, MIME allowlist `application/pdf, image/png, image/jpeg, image/webp`.
- Verify `anon`, `PATIENT`, `PHARMACIST`, and `ACCOUNTANT` cannot `SELECT`/`INSERT` into `reports`.
- Verify only `SUPER_ADMIN`/`CLINIC_ADMIN` can `DELETE` from `reports`.
- Verify `getSecureReportUrl()` rejects cross-clinic patient IDs and returns `300s` expiring signed URLs only for authorized staff.
- Verify `public-assets` enforces `2 MB` max size and image-only MIME types (`SVG` rejected).
