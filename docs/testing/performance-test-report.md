# Performance Test Report — Bhagwati Clinic

## 1. Observations & Static Analysis (Single-Clinic Scale)
- **Request-Scoped Auth Caching:** `getCurrentUser()` in `lib/auth.ts` is wrapped in React `cache()`, preventing duplicate Supabase/Prisma auth round-trips within a single server render pass.
- **Lazy Heavy Libraries:** `pdfmake`, `vfs_fonts`, and `html2canvas` in `lib/pdf.ts` are dynamically imported only when exporting/printing PDFs rather than bundled into initial route chunks.
- **Query Bounds & Aggregation:**
  - `getPatients()` caps at `500` records; `getInvoices()` caps at `150`; `getInventory()` caps at `250`; `getLabOrders()` and `getAuditLogs()` cap at `100`; `getPrescriptions()` and `getTreatments()` cap at `50`.
  - `getAnalyticsData()` batches metrics via `Promise.all` + `groupBy` + `_sum` aggregates.

## 2. Production First-Load Bundle Sizes (`next build`)
Observed across `18` App Router pages with shared JS chunk baseline `102 kB` and Middleware `89.5 kB`:
- Light pages (`/audit`, `/analytics`, `/follow-ups`, `/login`, `/patients`, `/reports`): `104 kB – 209 kB` First Load JS.
- Rich workspace pages (`/appointments`, `/billing`, `/inventory`, `/patients/[id]`, `/prescriptions`, `/treatments`, `/settings`, `/`): `113 kB – 219 kB` First Load JS (charts/Recharts isolated to `/` & `/analytics`).

## 3. Remaining Optimization Opportunities (Low Severity for Single-Clinic Scale)
- `getInventoryStats()` (`app/actions/inventory.ts`) and `getBillingStats()` (`app/actions/billing.ts`) fetch rows into Node.js memory to sum values instead of SQL aggregates; fast for single-clinic data (<5,000 rows) and straightforward to move to SQL aggregates if inventory/invoices exceed 10,000+ rows.
- Live load testing (`RT-01`) was **CANNOT VERIFY** without an isolated staging environment per testing safety rules.
