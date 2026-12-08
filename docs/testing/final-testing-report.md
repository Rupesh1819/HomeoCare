# Final Testing & Verification Report — Bhagwati Clinic

- **Current Branch:** `chore/major-dependency-upgrades` (branched from verified `feat/compliance-privacy-security` baseline `c3e10a3` / `tag: baseline-pre-major-upgrades`)
- **Latest Verified Stack:** `Next.js 16.5.1`, `Prisma 6.19.3`, `Zod 4.6.7`, `Node.js`
- **Testing Rules:** See [testing-strategy.md](./testing-strategy.md). Private raw audit notes remain excluded from Git via `.gitignore` (`docs/testing/security-audit.md`).

---

## 1. Automated & Live Verification Summary

| Suite / Check | Target | Status | Observed Evidence |
|---|---|---|---|
| **Prisma Schema Validation** (`npx prisma validate`) | Local `prisma/schema.prisma` | **PASS** | Valid schema (`LabOrder.labTest` `onDelete: Restrict`, 22 baseline models; compliance models queried safely via raw SQL behind `COMPLIANCE_DB_MIGRATED`). |
| **TypeScript Strict Check** (`npm run typecheck`) | Codebase (`tsc --noEmit`) | **PASS** | `0` TypeScript errors across all Server Actions, middleware, utilities, and UI pages. |
| **Unit, Compliance & Security Suite** (`npx tsx --test tests/*.test.ts`) | Mocked / unit | **PASS** | **14 / 14 passed**, `0` failed, `0` skipped (RBAC, feature flags, upload magic bytes & paths, Zod validation, atomic Lua Upstash rate limiter & prefix isolation, MFA policy, WhatsApp transport/consent guard, sanitized PDF metadata, CSP nonce builder, and public `/privacy-policy` route protection). |
| **Production Build** (`npm run build`) | Next.js 16.5.1 (Turbopack) | **PASS** | Compiled all 22 App Router routes + Proxy/Middleware cleanly (`PUBLIC_PRIVACY_BUILD_EXIT=0`, non-blocking Next 16 deprecation notice for `middleware.ts` -> `proxy.ts`). |
| **CSP Nonce & Route Auth HTTP Check** (`next start`) | Local built server | **PASS** | `GET /` -> `307 -> /login`; `GET /privacy` -> `307 -> /login`; `GET /privacy-policy` -> `200` (all `12/12` inline `<script>` tags matched rotating CSP `script-src 'self' 'nonce-...' 'strict-dynamic'`, `0` un-nonced scripts, `'unsafe-inline': false`). |
| **Shared Upstash Dual-Prefix Lua** | `handy-fawn-249721.upstash.io` | **PASS** | Disjoint `clinic:rl:stg:...` & `clinic:rl:prod:...` keys verified with independent atomic Lua `EVAL` sequences `[true, true, false]`. |
| **Staging E2E Security & MFA Suite** (`scripts/verify-staging.ts`, `verify_staging_deep.ts`, `verify_staging_0003.ts`) | Staging (`gcriclqpeouwhognduyy`) | **PASS** | Migrations `0000`–`0003` applied; `28/28` tables RLS enabled (`_prisma_migrations` locked, `internal_rls` helpers verified); all 8 staff/patient roles + Clinic B JWT RLS isolation; `reports` Storage isolation; 3 immutable triggers verified; real TOTP MFA (`aal1 -> aal2`); `anon` PostgREST & RPC blocked. |
| **Production Pre-Migration Backup & Restore** | `mtfoprotmjalnufevkkq` -> Local PG 17 | **PASS** | ACL-protected `pg_dump` (`72,847` bytes) restored 100% into temporary isolated scratch DB (`EXIT_BKP_RESTORE=0`) + `public-assets` Storage checked (`EXIT_STOR_BKP=0`). |
| **Production DB Post-Deploy Check** (`verify_prod_live_health.ts`, read-only) | Production (`mtfoprotmjalnufevkkq`) | **PASS** | Migrations `0000`–`0003` applied (`PROD_0003_DEPLOY_EXIT=0`, `PROD_HEALTH_0003_EXIT=0`); `28/28` `public` tables RLS enabled; `61` policies bound to `internal_rls.*`; `0` `anon` grants; `anon` PostgREST & RPC blocked; `3` triggers active; `97` rows preserved (`AuditLog` `35 -> 42`); `reports` (`10 MB`, private) & `public-assets` (`2 MB`) configured; **0 Advisor `ERROR`s and 0 DB function `WARN`s**. |
| **Dependency Audit** (`npm audit` & `npm audit --omit=dev`) | `package-lock.json` | **4 High Remain** | Reduced from `7` -> `4` (resolved `zod`, `next`, `postcss`). Remaining `4` High (`prisma`, `@prisma/config`, `deepmerge-ts`, `effect`) are CLI/config tooling dependencies deferred with `prisma@^6.19.3` (`7.10.1` breaking adapter refactor documented in `docs/compliance/dependency-upgrade-plan.md`). |

---

## 2. Unverified / Pending Scope
1. **Live Hosted App E2E Browser/API Tests:** Code on `chore/major-dependency-upgrades` is not yet merged to `main`, pushed to GitHub, or deployed to production hosting; live browser flows with real staff `/mfa-enroll` and `COMPLIANCE_DB_MIGRATED="true"` remain pending deployment.
2. **Runtime Rollback Execution (`0003/rollback.sql`):** Validated statically (`60/60` policy bindings matched), not executed live against staging so staging stayed hardened.
3. **Auth Dashboard Toggle:** Enable Leaked Password Protection in Supabase Auth dashboard for `mtfoprotmjalnufevkkq`.
