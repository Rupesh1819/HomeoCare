# Major Dependency Upgrade Plan (Separate Branch Only)

> **Isolation Rule:** Do **NOT** combine major dependency upgrades with the compliance staging migration (`feat/compliance-privacy-security`). Execute all three major upgrades on a separate branch (`chore/major-dependency-upgrades`) branched from the verified baseline.

---

## Baseline & Target Matrix

| Step | Dependency | Current | Target | Advisories Resolved | Compatibility & Verification Focus |
|---|---|---|---|---|---|
| **1** | `zod` | `^3.24.0` | `4.6.7` | `GHSA-mrhx-c7xc-m3w5` (`1243066`, High) | Check all schemas in [lib/validation.ts](file:///c:/Users/RUPESH%20SHETE/Desktop/Clinic%20management/lib/validation.ts) (`errorMap`, `.issues`, email/string refinements); run `npm run typecheck` + `npx tsx --test tests/*.test.ts`. |
| **2** | `next` (`postcss`) | `^15.5.0` | `16.5.1` | `1117015`, `1124252`, `1130709`, `1139510` | Verify App Router `async` `params`/`searchParams`/`headers`/`cookies`, Edge `middleware.ts`, `next.config.mjs` headers/CSP, and client `pdfmake` bundle; run `npm run build` + `npm run typecheck` + full route smoke checks. |
| **3** | `prisma` & `@prisma/client` | `^6.19.0` | `7.10.1` | `GHSA-ggr8-5vv4-36mx` (`1145093`), `GHSA-7589-6fvf-x4pw` (`1248071`) | Migrate `package.json#prisma` seed config to `prisma.config.ts` (already warned by Prisma 6.19), run `npx prisma validate` + `npx prisma generate`, and verify all `$queryRaw` / `$transaction` paths. |

## Mandatory Gate Between Steps
1. Commit each step cleanly with `git tag baseline-pre-major-upgrades` preserved before starting.
2. After **each** individual upgrade: run `npx prisma validate`, `npm run typecheck`, `npx tsx --test tests/*.test.ts`, and `npm run build`.
3. Never merge into compliance/release branches until `npm audit --omit=dev` reports `0` high/critical advisories and staging smoke tests pass.
