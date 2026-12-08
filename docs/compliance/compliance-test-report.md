# Compliance Test & Validation Report — Bhagwati Clinic

> **Date:** 2026-12-08  
> **Git Branch:** `feat/compliance-privacy-security`  
> **Environment Note:** Tests executed safely against application code + local Next.js build (`COMPLIANCE_DB_MIGRATED` disabled). **No migrations or test mutations were executed on live Supabase PostgreSQL.**

| Test ID | Requirement Tested | Expected Result | Actual Result | Status | Evidence |
|---|---|---|---|---|---|
| `CMP-T-01` | Prisma schema syntax & relational validity | `prisma validate` exits 0 | Schema validated cleanly | **PASS** | `npx prisma validate` |
| `CMP-T-02` | TypeScript strict compilation across refactored permissions, privacy, amendments & UI | `tsc --noEmit` exits 0 | Exited 0 with 0 errors | **PASS** | `npm run typecheck` |
| `CMP-T-03` | Production Next.js build (`next build` 15.5.29) across all 19 routes + Middleware | All routes bundle cleanly | All 19 routes (`/`, `/privacy`, `/login`, `/settings`, etc.) & middleware compiled cleanly | **PASS** | `NEXT_DIST_DIR=.next-build npm run build` |
| `CMP-T-04` | Role-based authorization (`PATIENT` denied all; least privilege per 6 active staff roles) | `PATIENT` = false everywhere; cross-role restrictions pass | Verified across `hasPermission()` matrix | **PASS** | `tests/compliance-security.test.ts` (2 tests) |
| `CMP-T-05` | Feature flags gate `VIDEO`, AI, Online Payments & un-migrated DB compliance features | All 4 return `false` by default | Verified all 4 flags return `false` | **PASS** | `tests/compliance-security.test.ts` |
| `CMP-T-06` | Storage upload magic bytes, MIME allowlist, size limit & path traversal checks | Rejects disguised HTML/PDF, SVG logos, empty/oversized payloads, `../` paths | All assertions passed | **PASS** | `tests/compliance-security.test.ts` (2 tests) |
| `CMP-T-07` | Validation & anti-mass-assignment schemas (`Patient`, `Vitals`, `Inventory`, `Staff`) | Strips `isArchived`/`clinicId`/`quantity`; blocks weak staff passwords & `SUPER_ADMIN` escalation | All assertions passed | **PASS** | `tests/compliance-security.test.ts` |
| `CMP-T-08` | Authentication/mutation sliding-window rate limiter | Allows up to limit then blocks with `retryAfterSec` | Passed | **PASS** | `tests/compliance-security.test.ts` |
| `CMP-T-09` | Live PostgreSQL RLS (`anon` denial, cross-role PostgREST select/write, clinic isolation) | RLS blocks `anon`, `PATIENT`, and cross-clinic queries | Pending Migration `0002` review & staging execution | **BLOCKED** | Awaiting DB migration approval |
| `CMP-T-10` | Live Supabase Storage `reports` bucket upload, cross-patient IDOR & signed URL download | Private `reports` bucket enforces ownership & `300s` signed URLs | Pending Migration `0002` (`reports` bucket does not exist in live Storage yet) | **BLOCKED** | Awaiting DB/Storage migration approval |
| `CMP-T-11` | Live DB consent persistence, withdrawal, rights request & `ClinicalAmendment` E2E | Inserts `ConsentRecord`, withdraws & logs `ClinicalAmendment` rows | Code implemented behind `COMPLIANCE_DB_MIGRATED=true`; DB execution pending Migration `0001` | **NOT RUN** (DB) | Verified TypeScript/UI build only |
| `CMP-T-12` | Live DB concurrent double-payment, refund, expired-batch dispense & slot double-booking E2E | Transactions serialize & expired dispense fails | Code verified cleanly; live DB mutation withheld per production DB protection rule | **NOT RUN** (DB) | Requires isolated staging DB |
| `CMP-T-13` | Isolated PostgreSQL backup & Storage object restore drill | Backup restores cleanly to isolated staging instance | No staging DB provisioned yet | **NOT RUN** | Requires staging Supabase project |
