# Database Test Report — Bhagwati Clinic

## 1. Schema Verification
- **Engine:** PostgreSQL via Prisma (`prisma/schema.prisma`, 22 models, 8 enums).
- **Schema Check:** `npx prisma validate` **PASS**.
- **PgBouncer Compatibility:** `lib/prisma.ts` normalizes Supabase transaction pooler URL (`pgbouncer=true`) and preserves singleton client in dev.

## 2. Integrity & Constraint Findings Fixed
1. **Single-Clinic Determinism (`lib/clinic.ts`):** Replaced inconsistent `prisma.clinic.findFirst()` queries across `patients.ts`, `appointments.ts`, `billing.ts`, `inventory.ts`, `search.ts`, `backup.ts`, `upload.ts`, `treatments.ts`, `settings.ts`, and `lib/audit.ts` with a single deterministic `getPrimaryClinic()` helper prioritizing the user's `clinicId` / `Bhagwati Clinic`.
2. **Referential Integrity on Lab Catalog (`prisma/schema.prisma` & `app/actions/lab.ts`):** Changed `LabOrder.labTest` from `onDelete: Cascade` to `onDelete: Restrict`, and updated `deleteLabTest()` to deactivate (`active: false`) rather than delete when historical `LabOrder` rows exist.
3. **Transactional Atomicity:**
   - Wrapped `createInvoice` + initial `Payment` inside `prisma.$transaction`.
   - Wrapped `recordPayment` inside `Serializable` `prisma.$transaction` to prevent overpayment races.
   - Wrapped `createAppointment` and `rescheduleAppointment` conflict checks inside `Serializable` transactions.
   - Wrapped `updateInventoryItem` quantity adjustments inside `prisma.$transaction` to guarantee a matching `StockTransaction` row.
   - Added retry-on-`P2002` sequential ID allocation for `PAT-*`, `APT-*`, and `INV-*`.
4. **Archived Record Filtering:** `getPatientById()` and `searchPatients()` now explicitly filter `isArchived: false`.
