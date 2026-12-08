# Testing Strategy — Bhagwati Clinic Management Software

## 1. Scope & Context
- **Application:** `bhagwati-clinic` (single-clinic management application)
- **Architecture:** Next.js 15 App Router, React 19, TypeScript (`strict`), Prisma 6 + PostgreSQL, Supabase Auth + private `reports` storage bucket, 19 Server Action modules (`app/actions/*.ts`), 0 REST routes (`app/api/**`).

## 2. Testing Rules & Safety Constraints
- Use synthetic patient records only in isolated staging/local test databases.
- Never run destructive tests or flood tests against production data.
- Never trigger real emails, SMS, WhatsApp broadcasts, or financial gateway transactions during automated tests.
- Never store secrets, tokens, or passwords in test fixtures or reports.

## 3. Recommended Multi-Layer Automated Testing Stack
1. **Static & Schema Checks (Active):**
   - `npx prisma validate` — validates relational integrity, enums, and unique keys.
   - `npm run typecheck` (`tsc --noEmit`) — verifies TypeScript strict contracts across Server Actions and Client Components.
   - `npm run build` (`next build`) — verifies Next.js server/client boundaries and bundling across all 18 routes.
   - `npm audit` — scans dependency advisories.
2. **Unit & Contract Testing (Recommended: `vitest`):**
   - Test Zod schemas in `lib/validation.ts` (patient registration, vitals bounds, inventory, staff invite).
   - Test `lib/upload-security.ts` (magic byte checks, MIME/extension mismatches, path traversal prevention).
   - Test `lib/csv.ts` formula injection neutralization.
   - Test billing math, slot overlap calculation, and single-clinic resolution (`lib/clinic.ts`).
3. **Server Action Integration & Concurrency Testing (Recommended: `vitest` + isolated test PostgreSQL DB):**
   - Test RBAC denial across all 7 staff roles + `PATIENT` rejection.
   - Test `recordPayment` and `createAppointment` concurrency serialization.
   - Test `deleteLabTest` safe deactivation when linked to `LabOrder`.
4. **End-to-End & Accessibility Testing (Recommended: `playwright` + `@axe-core/playwright`):**
   - Critical clinic journeys: Login -> Patient registration -> Appointment booking -> 1-step Consultation -> Lab Dashboard report upload -> Pharmacy Dispense -> Billing payment & receipt -> PDF downloads.
   - Desktop (`1280x800`), Tablet (`768x1024`), and Mobile (`390x844`) responsive checks + WCAG AA accessibility checks.
5. **Secret Scanning (Recommended: `gitleaks`):**
   - Pre-commit / CI secret scanning to ensure `.env` and service keys never enter source control.
