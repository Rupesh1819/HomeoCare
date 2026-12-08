# Final Production-Readiness Remediation Plan — Bhagwati Clinic

- **Current Branch:** `feat/compliance-privacy-security` (uncommitted working tree on `86d0dcb`)
- **Production Database:** `mtfoprotmjalnufevkkq` (Migrations `baseline`, `0001`, `0002` applied; **DO NOT** run new DDL without staging test + explicit approval)
- **Staging Database:** `gcriclqpeouwhognduyy` (isolated sandbox for Migration `0003`, upgrade compatibility tests, and MFA/RLS rehearsal)
- **Feature Flag State:** `COMPLIANCE_DB_MIGRATED` remains **disabled/unset** until app deployment, staff `/mfa-enroll`, and smoke checks succeed.

---

## Priority 1 — Resolve All 7 `npm audit` Vulnerabilities (`chore/major-dependency-upgrades`)

Observed baseline (`npm audit`): **7 advisories (`0` Critical, `6` High, `1` Moderate)** across `zod`, `next` / `postcss`, and `prisma` / `@prisma/config` / `deepmerge-ts` / `effect`.
Execute strictly on a **separate branch** (`chore/major-dependency-upgrades`) branched after committing and tagging `feat/compliance-privacy-security` (never mix breaking upgrades blindly with uncommitted compliance work):

1. **Pre-Upgrade Isolation & Backup Tag:**
   - Commit clean baseline on `feat/compliance-privacy-security` (with explicit user approval), create `git tag baseline-pre-major-upgrades`, and branch `git checkout -b chore/major-dependency-upgrades`.
2. **Step 1A — Upgrade `zod` (`^3.24.0 -> 4.6.7`, resolves 1 High advisory):**
   - Audit all schemas in [lib/validation.ts](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/lib/validation.ts) (e.g., `optionalEmail`, `optionalDateStr`, `createPatientSchema`, `.refine()`, `.issues` / error-formatting calls across Server Actions).
   - Gate: `npm run typecheck`, `npx tsx --test tests/*.test.ts`.
3. **Step 1B — Upgrade `next` (`^15.5.0 -> 16.5.1`, resolves `next` Moderate + `postcss` High advisories):**
   - Audit App Router `params` / `searchParams` / `headers()` / `cookies()` async signatures, [middleware.ts](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/middleware.ts) (`proxy`/middleware conventions in Next 16), [next.config.mjs](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/next.config.mjs), `pdfmake`, `recharts`, and `html2canvas` client bundling.
   - Gate: `npm run typecheck`, `npx tsx --test tests/*.test.ts`, `npm run build`.
4. **Step 1C — Upgrade `prisma` & `@prisma/client` (`^6.19.0 -> 7.10.1`, resolves 4 High advisories on `prisma`/`@prisma/config`/`deepmerge-ts`/`effect`):**
   - Migrate `package.json#prisma` (`seed`) to `prisma.config.ts` (already flagged as deprecated in Prisma 6.19).
   - Verify generated client import paths, adapter/datasource config, all `$queryRaw` / `$executeRaw` / `$transaction` paths, and `prisma migrate status` against **staging (`gcriclqpeouwhognduyy`)** only.
   - Gate: `npx prisma validate`, `npx prisma generate`, `npm run typecheck`, `npx tsx --test tests/*.test.ts`, `npm run build`.
5. **Exit Gate for Priority 1:** `npm audit` (and `npm audit --omit=dev`) reports **`0` Critical and `0` High/Moderate advisories**, and all staging tests pass.

---

## Priority 2 — Resolve Remaining 5 Supabase Security Advisor Findings Safely

Observed findings on `mtfoprotmjalnufevkkq` (`supabase_mcp:get_advisors`): `0` app-table RLS errors remain; **1 `ERROR` + 4 `WARN`** items remain:

| # | Finding | Root Cause | Safe Remediation (Staging First -> Explicit Prod Approval) |
|---|---|---|---|
| 1 | `rls_disabled_in_public` (`ERROR`): `public._prisma_migrations` | Migration `0002` enabled RLS on all 27 app tables, leaving Prisma's internal table without RLS | Add in Migration `0003`: `ALTER TABLE "public"."_prisma_migrations" ENABLE ROW LEVEL SECURITY; REVOKE ALL ON TABLE "public"."_prisma_migrations" FROM PUBLIC, anon, authenticated;` (`postgres` / `DIRECT_URL` retains access) |
| 2 | `function_search_path_mutable` (`WARN`): `public.prevent_immutable_row_mutation()` | Trigger function in [0001/migration.sql](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/prisma/migrations/20261208000001_compliance_schema_and_audit/migration.sql#L174-L181) lacks fixed `search_path` | Add `SET search_path = ''` via `ALTER FUNCTION public.prevent_immutable_row_mutation() SET search_path = '';` |
| 3 | `anon_security_definer_function_executable` (`WARN`, 4 functions) | [0002/migration.sql](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/prisma/migrations/20261208000002_supabase_rls_and_storage/migration.sql#L73-L77) only ran `REVOKE ALL ... FROM PUBLIC` on `current_staff_record()`, leaving default `PUBLIC`/`anon` grants on the other helpers | Explicitly `REVOKE ALL ON FUNCTION ... FROM PUBLIC, anon;` on `current_staff_record()`, `is_active_staff()`, `current_staff_clinic_id()`, `has_staff_role(TEXT[])` |
| 4 | `authenticated_security_definer_function_executable` (`WARN`, 4 functions) | Helpers reside in PostgREST-exposed `public` schema with `GRANT EXECUTE ... TO authenticated` so RLS policies can call them | **Option A (Recommended, verify in staging):** Create non-exposed schema `internal_rls` (not in PostgREST `db_schemas`), grant `USAGE` on `internal_rls` + `EXECUTE` on moved helpers to `authenticated` so RLS continues working while `/rest/v1/rpc/...` exposure disappears.<br>**Option B:** Keep `authenticated` grants inside `public` and document as intentional RLS dependency if moving schema policies is deferred. |
| 5 | `auth_leaked_password_protection` (`WARN`) | Supabase Auth HIBP check disabled | Enable **Leaked Password Protection** in Supabase Dashboard -> Authentication -> Password Security (staging `gcriclqpeouwhognduyy` first, then production `mtfoprotmjalnufevkkq`). |

**Strict Execution Order:** Author `prisma/migrations/20261208000003_security_advisor_hardening/migration.sql` + `rollback.sql` -> test `run_staging_suite.ts` + `verify_staging_deep.ts` + Advisor check on **staging (`gcriclqpeouwhognduyy`)** -> request **explicit production deployment approval** before touching `mtfoprotmjalnufevkkq`.

---

## Priority 3 — Implement CSP Nonce Strategy (Remove `'unsafe-inline'` Where Feasible)

Observed codebase facts:
- `dangerouslySetInnerHTML`: **`0` occurrences** across `app/`, `components/`, and `lib/`.
- `app/layout.tsx`: already sets `export const dynamic = "force-dynamic";`, so dynamic per-request nonces will not break static prerendering.
- `style={{ ... }}` attributes: **`473` occurrences** across JSX components, plus `recharts` SVG/HTML inline styles and `pdfmake` client generation.

**Feasibility & Phased Implementation:**
1. **Immediate (Feasible Now — Remove `'unsafe-inline'` from `script-src`):**
   - Generate a cryptographic per-request nonce (`crypto.randomUUID()` / base64) in [lib/supabase/middleware.ts](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/lib/supabase/middleware.ts) (`updateSession`).
   - Forward `x-nonce` on the request headers passed into `NextResponse.next({ request: { headers: requestHeaders } })`, and set `Content-Security-Policy` dynamically on `supabaseResponse` (including redirect responses if HTML is rendered, while keeping static security headers like `X-Frame-Options`, `X-Content-Type-Options`, `HSTS` in [next.config.mjs](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/next.config.mjs) without duplicate `Content-Security-Policy`).
   - Use:
     - Production `script-src`: `'self' 'nonce-<nonce>' 'strict-dynamic'` (removing `'unsafe-inline'`).
     - Development `script-src`: keep `'unsafe-eval'` alongside `'nonce-<nonce>'` only when `NODE_ENV !== 'production'` for React/Next HMR.
   - Update [app/layout.tsx](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/app/layout.tsx) to `await headers()` and extract `x-nonce` so Next.js automatically propagates `nonce` onto its hydration/RSC inline scripts, and verify in Chromium DevTools that zero CSP script violations occur across all routes.
2. **`style-src` Assessment (`'unsafe-inline'` retained short-term, tracked for v2 cleanup):**
   - Because CSP nonces apply only to `<style>` elements and **do not authorize `style="..."` HTML attributes** (`473` existing JSX `style={{...}}` occurrences plus `recharts`), dropping `'unsafe-inline'` from `style-src` immediately would break charts and dynamic layout positioning.
   - Keep `style-src 'self' 'unsafe-inline' https://fonts.googleapis.com` for Phase 1 launch, and track replacing dynamic `style={{...}}` attributes with CSS custom properties / utility classes as a separate UI cleanup milestone.

---

## Priority 4 — Compatibility Gate & Application Deployment Sequence

Do **not** deploy until every gate below passes in order:
1. `npx prisma validate` (`EXIT=0`)
2. `npm run typecheck` (`EXIT=0`)
3. `npx tsx --test tests/*.test.ts` (**12/12 PASS** + any new CSP/Zod v4/Prisma 7 regression tests)
4. `npm run build` (`EXIT=0`)
5. `npm audit --omit=dev` (`0` Critical/High)
6. Live staging run (`gcriclqpeouwhognduyy`): `run_staging_suite.ts`, `scripts/verify-staging.ts`, `verify_staging_deep.ts`, `test_shared_upstash_prefixes.ts`, plus staging browser smoke test (`npm run start` pointed at staging).
7. Commit & push only upon explicit user approval, then deploy application code to production hosting with:
   - `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `RATE_LIMIT_KEY_PREFIX="prod"`
   - `REQUIRE_PRIVILEGED_MFA="true"`
   - Initially `COMPLIANCE_DB_MIGRATED="false"`
8. Have all `SUPER_ADMIN`, `CLINIC_ADMIN`, and `DOCTOR` accounts log in and complete TOTP setup at `/mfa-enroll`.
9. Only after auth, MFA, CSP headers, and core clinical flows pass live smoke checks, flip `COMPLIANCE_DB_MIGRATED="true"` and verify `/privacy` and clinical amendment routes.

---

## Priority 5 — Production Browser & API End-to-End Test Plan

Execute in staging first, then against the deployed production URL during maintenance verification (before opening to live patients):

| Area | Exact E2E / API Cases to Verify Live | Pass Criteria |
|---|---|---|
| **Headers & CSP** | Inspect HTTP response headers + browser Console across `/login`, `/`, `/patients`, `/analytics`, `/prescriptions`, `/reports`, `/privacy`, `/settings` | Zero CSP `script-src` console violations; `'unsafe-inline'` absent from `script-src`; `HSTS`, `X-Frame-Options: DENY`, `nosniff` present |
| **Auth & TOTP MFA** | Login with `SUPER_ADMIN`, `CLINIC_ADMIN`, `DOCTOR` -> `/mfa-enroll` -> sign out & sign back in (`aal1 -> /login?mfa=required -> aal2`) -> login as `RECEPTIONIST` / `PHARMACIST` | Privileged roles enforced to `AAL2`; direct `/api` or dashboard routes redirect/reject while at `AAL1`; rate-limiter triggers on repeated bad logins |
| **Patient, Treatment & Amendments** | Create/edit patient -> record treatment & vitals -> attempt clinical amendment with `COMPLIANCE_DB_MIGRATED="true"` -> inspect `AuditLog` | `AuditLog` records action; `ClinicalAmendment` linked properly; PDF prescription downloads with sanitized Clinic/Doctor metadata |
| **Billing & Inventory Guards** | Create invoice + cash payment; add stock batch + test expired batch block; attempt `Payment` / `StockTransaction` edit or delete | Append-only guarantees preserved; stock decrements atomically; expired batch rejected |
| **Private Medical Reports (`reports`)** | Upload valid PDF/PNG (`DOCTOR`), reject disguised `.exe`/oversized file, fetch signed URL (`DOCTOR`), test unauthorized download as `PHARMACIST` or cross-tenant | Valid upload succeeds; magic-byte/size check blocks spoofed payload; unauthorized role/signed URL blocked |
| **Privacy Notice & Consent** | Publish active v1 `PrivacyNotice` (`EN`/`MR`), record `GRANTED` & `WITHDRAWN` `ConsentRecord`, trigger WhatsApp action under `WITHDRAWN` and missing Cloud API credentials | `WHATSAPP_DISPATCH_BLOCKED` logged; consent withdrawal strictly blocks outbound dispatch |
| **Backup Snapshot Check** | Confirm automated/scheduled backup plan on production Supabase project and verify `verify_prod_live_health.ts` read-only (`27/27` RLS, `61` policies, `0` `anon` grants) | All production invariants intact |

---

## Priority 6 — Legal, Compliance & Clinic-Owner Approvals Required Before Real Patients

From [legal-review-open-items.md](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/docs/compliance/legal-review-open-items.md) and [production-launch-checklist.md](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/docs/compliance/production-launch-checklist.md):

### A. Clinic Owner & Governance Sign-Off Checklist
- [ ] **Supabase Hosting & Backup Plan:** Confirm upgrade or backup/PITR/RPO/RTO policy for `mtfoprotmjalnufevkkq` (currently Free tier — no built-in Supabase PITR).
- [ ] **Residual Sample/Demo Data Decision:** Decide cleanup/archival plan for pre-launch sample rows (`95` rows including `"HomeoCare Pro"` clinic `cmrvtjtrb0000ipy4i71ne0dj`) before real patient onboarding.
- [ ] **Clinic Identity (`/settings`):** Enter verified Clinic Name, Registration Number, GSTIN, physical address (Paithan / Chhatrapati Sambhajinagar), operating hours, and doctor qualifications/registration numbers.
- [ ] **Grievance Officer (`/settings`):** Enter verified Grievance Officer Name, Email, and Phone for DPDP patient rights requests.
- [ ] **Privacy Notice (`/privacy`):** Approve and publish active versioned Privacy Notice (English and Marathi).
- [ ] **Retention Schedule (`/privacy`):** Approve exact retention durations across all 9 `RetentionPolicy` categories (`PATIENT_PROFILE`, `MEDICAL_RECORDS`, `PRESCRIPTIONS`, `LAB_REPORTS`, `INVOICES`, `PAYMENTS`, `AUDIT_LOGS`, `CONSENT_RECORDS`, etc.).

### B. Indian Legal Counsel & Chartered Accountant Sign-Off Checklist
- [ ] **DPDP Staggered Transition:** Approve IT Act Sec. 43A / SPDI Rules 2011 baseline now leading into full DPDP Rules enforcement (`May 13, 2027`).
- [ ] **State Clinical Registration:** Confirm Maharashtra Nursing Homes Registration Act / Clinical Establishments outpatient registration & bilingual rate card rules.
- [ ] **Prescription Validity & Signatures:** Confirm practitioner authority (`MCH`/`NCH`/`NMC`, `M.D. (Hom.)` / `C.C.M.P.`) and whether Aadhaar eSign / DSC is required for formal records or future telemedicine.
- [ ] **Dispensary Scope (Drugs & Cosmetics Rules):** Confirm Schedule K / Rule 123 in-clinic dispensing boundaries (no public retail pharmacy counter without retail Drug License).
- [ ] **Bio-Medical Waste Rules, 2016:** Verify valid MPCB authorization and CBMWTF pickup agreement.
- [ ] **CERT-In & Data Localization:** Confirm 180-day log retention and vendor region/reporting compliance (`mtfoprotmjalnufevkkq` region & Supabase logs).
- [ ] **GST Classification (`SAC 9993`):** CA confirmation of nil-rate healthcare services vs any taxable supplies/cosmetics.
- [ ] **Executed Contracts & DPAs:** Sign `clinic-developer-agreement-draft.md`, `data-processing-agreement-draft.md`, and verify Supabase / Upstash DPAs. Keep Video Teleconsultation, AI Clinical Assistance, and Online Payments permanently disabled (`false`) until their specific regulatory approvals are completed.

---

## Remaining Technical & Operational Blockers
1. **Uncommitted Working Tree:** `feat/compliance-privacy-security` changes are still uncommitted locally (`86d0dcb`).
2. **7 `npm audit` Advisories (`6` High, `1` Moderate):** Major upgrades (`zod@4`, `next@16`, `prisma@7`) pending on separate branch.
3. **5 Supabase Advisor Findings on `mtfoprotmjalnufevkkq`:** `_prisma_migrations` RLS, trigger `search_path`, `SECURITY DEFINER` function grants/schema isolation, and Auth Leaked Password Protection.
4. **CSP `script-src 'unsafe-inline'`:** Still active in [next.config.mjs](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/next.config.mjs) until Priority 3 middleware nonce migration is implemented.
5. **No Live Hosted Web-App E2E Run Yet:** Application not yet deployed to hosting URL; `COMPLIANCE_DB_MIGRATED` not yet enabled; privileged staff MFA enrollment pending.
6. **Legal & Clinic-Owner Sign-Off Pending:** Governance data (`/settings`, `/privacy`), Supabase backup plan, sample data cleanup, and lawyer/CA sign-offs remain open.

---

## Recommended Immediate Next Action
1. **Commit `feat/compliance-privacy-security` locally** (after your approval — do not push yet) to lock in the verified compliance baseline (`git tag baseline-pre-major-upgrades`).
2. **Create `chore/major-dependency-upgrades`** to execute **Priority 1** (`zod@4.6.7`, `next@16.5.1`, `prisma@7.10.1`) + **Priority 3** (CSP `script-src` nonce in middleware + `app/layout.tsx`) + prepare **Priority 2** (`Migration 0003` + `rollback.sql`), and validate everything on **staging (`gcriclqpeouwhognduyy`)** before requesting approval for production cutover.
