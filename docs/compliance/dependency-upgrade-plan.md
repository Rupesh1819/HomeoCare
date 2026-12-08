# Major Dependency Upgrade Plan (Separate Branch Only)

> **Isolation Rule:** Do **NOT** combine major dependency upgrades with the compliance staging migration (`feat/compliance-privacy-security`). Execute all three major upgrades on a separate branch (`chore/major-dependency-upgrades`) branched from the verified baseline.

---

## Baseline & Target Matrix

| Step | Dependency | Current | Target | Advisories Resolved | Compatibility & Verification Focus |
|---|---|---|---|---|---|
| **1** | `zod` | `^3.24.0` -> **`4.6.7` (DONE)** | `4.6.7` | `GHSA-mrhx-c7xc-m3w5` (`1243066`, High) — **RESOLVED** | Upgraded cleanly on `chore/major-dependency-upgrades` (`e42328f`); `typecheck` & unit tests pass. |
| **2** | `next` (`postcss`) | `^15.5.0` -> **`16.5.1` (DONE)** | `16.5.1` | `postcss` High + `next` Moderate — **RESOLVED** | Upgraded cleanly on `chore/major-dependency-upgrades` (`c212c71`); `typecheck`, unit tests, & `next build` pass (`middleware` deprecation warning noted for future `proxy.ts` rename). |
| **3** | `prisma` & `@prisma/client` | `^6.19.0` -> **`^6.19.3` (DEFERRED `7.10.1`)** | `7.10.1` | `prisma`, `@prisma/config`, `deepmerge-ts`, `effect` (`4` High advisories **REMAIN**) | **Stopped on breaking changes (`P1012`):** `7.10.1` removes `url`/`directUrl` from `schema.prisma`, requires `prisma.config.ts` + `@prisma/adapter-pg` driver-adapter refactor across `lib/prisma.ts` & scripts, and still pulls upstream `effect` (`ReDoS`) leaving `3` High advisories. Reverted to `^6.19.3` (`4f832d4`) per Option A. |

## Current `npm audit` Status on `chore/major-dependency-upgrades`
- **Total Advisories:** `4` High, `0` Critical, `0` Moderate, `0` Low (`npm audit --omit=dev` also `4` High).
- **Resolved (`3`):** `zod` (High), `postcss` (High), `next` (Moderate).
- **Remaining (`4`):** `prisma`, `@prisma/config`, `deepmerge-ts`, `effect` (deferred until Prisma 7 driver-adapter refactor & upstream `effect` fix in `@prisma/config`).

## Mandatory Gate Between Steps
1. Commit each step cleanly with `git tag baseline-pre-major-upgrades` preserved before starting.
2. After **each** individual upgrade: run `npx prisma validate`, `npm run typecheck`, `npx tsx --test tests/*.test.ts`, and `npm run build`.
3. Never merge into compliance/release branches until `npm audit --omit=dev` reports `0` high/critical advisories and staging smoke tests pass.
