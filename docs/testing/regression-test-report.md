# Regression Test Report — Bhagwati Clinic

## 1. Checks Executed After Phase 14 Fixes

| Check | Command | Outcome | Notes |
|---|---|---|---|
| **Non-Breaking Dependency Patches** | `npm audit fix` | **PASS** (`0` Critical remaining) | Upgraded `next` `15.5.19` -> `15.5.29`, `sharp` -> `0.35.6`, `nanoid`, `browserslist`, `postcss-selector-parser`, `source-map-js`. Remaining `7` advisories (`1` Moderate, `6` High) require breaking semver-major upgrades (`next@16.5.1`, `prisma@7.10.1`, `zod@4.6.7`). |
| **Database Schema Validation** | `npx prisma validate` | **PASS** | Validated all 22 models including `LabOrder.labTest` `onDelete: Restrict`. |
| **TypeScript Strict Check** | `npm run typecheck` (`tsc --noEmit`) | **PASS** (`exit 0`) | Zero TypeScript errors across all hardened Server Actions, utilities, and UI pages. |
| **Production Build & Route Check** | `NEXT_DIST_DIR=.next-build npm run build` | **PASS** (`exit 0`) | Compiled Next.js `15.5.29` cleanly across all `18` App Router routes and Middleware (`89.6 kB`). |

## 2. Modified Modules Under Regression
- **Security & Auth:** `lib/auth.ts`, `lib/supabase/middleware.ts`, `next.config.mjs`, `app/actions/staff.ts`, `app/actions/upload.ts`, `lib/upload-security.ts`
- **Role Guards & Single-Clinic Consistency:** `lib/clinic.ts`, `app/actions/patients.ts`, `app/actions/vitals.ts`, `app/actions/appointments.ts`, `app/actions/lab.ts`, `app/actions/search.ts`, `app/actions/notifications.ts`, `app/actions/follow-ups.ts`, `app/actions/treatments.ts`, `app/actions/settings.ts`, `app/actions/backup.ts`, `lib/audit.ts`
- **Transactions, Validation & Accounting:** `lib/validation.ts`, `app/actions/billing.ts`, `app/actions/inventory.ts`, `app/actions/analytics.ts`, `lib/csv.ts`, `prisma/schema.prisma`, `app/(dashboard)/settings/SettingsClient.tsx`, `app/(dashboard)/reports/ReportsClient.tsx`

## 3. Unverified Runtime Scope
- Interactive authenticated multi-role E2E tests and concurrent database transaction tests were **not** executed against the live production database (`CANNOT VERIFY` without a dedicated test database).
