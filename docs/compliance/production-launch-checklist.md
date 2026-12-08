# Production Launch Checklist — Maharashtra Single Clinic

> **Status:** **PRODUCTION DB MIGRATED (`mtfoprotmjalnufevkkq`) — APP CUTOVER & GOVERNANCE ITEMS REMAINING**

## A. Database & Storage Prerequisites
- [x] Reviewed & approved `Migration 0001` and `Migration 0002` SQL + rollback scripts + Option B baseline (`61CE3FC0...`, `EFAA061D...`, `5A4AD8C1...`).
- [x] Verified pre-migration `pg_dump` backup (`72,847` bytes, SHA-256 `681292CBF85B98AA1911F441E1D7A18367C0862AA93802FF685D27B18CCE340E`, NTFS ACL-protected outside repo) & isolated local PostgreSQL 17 `pg_restore` (`22` tables, `8` enums, `241` cols, `73` indexes, `37` FKs, `90` total rows matched 100%, `EXIT_BKP_RESTORE=0`).
- [x] Checked & backed up `"public-assets"` manifest (`0` objects currently in production bucket, `EXIT_STOR_BKP=0`).
- [x] Tested `20260101000000_baseline_schema`, `0001`, & `0002` on isolated staging (`gcriclqpeouwhognduyy`) cleanly.
- [x] Executed production `npx prisma migrate resolve --applied 20260101000000_baseline_schema`, `npx prisma migrate deploy` (`0001` + `0002`), and `npx prisma migrate status` (`EXIT_PROD_DEPLOY=0`).
- [x] Confirmed production RLS (`rowsecurity = true`) on all `27` public app tables, `61` policies, `0` `anon` table privileges, `anon` PostgREST rejection (`anonPostgrestBlocked: true`), `90` preserved rows, and `3` immutable triggers (`EXIT_PROD_VERIFY=0`).
- [x] Confirmed production private `reports` bucket (`public = false`, `10 MB`, strict MIME allowlist) and `public-assets` bucket restrictions (`2 MB`, `png`/`jpeg`/`webp`).
- [ ] Set `COMPLIANCE_DB_MIGRATED=true` in production deployment env after deploying `feat/compliance-privacy-security` app build & completing initial MFA sign-in checks.
- [ ] Decided cleanup plan for residual `"HomeoCare Pro"` clinic row (`cmrvtjtrb0000ipy4i71ne0dj`).

## B. Clinic Governance & Legal Prerequisites (Owner + Lawyer Sign-Off)
- [ ] Verified Supabase production plan (`mtfoprotmjalnufevkkq` is currently Free tier — confirm backup/PITR/RPO/RTO policy).
- [x] Captured ACL-protected `pg_dump` + ran isolated local PostgreSQL 17 `pg_restore` verification prior to cutover (`EXIT_BKP_RESTORE=0`).
- [ ] Entered real clinic registration number, GSTIN, verified address, operating hours, and doctor credentials/qualifications in Settings / Staff DB.
- [ ] Entered verified Grievance Officer Name, Email & Phone in Settings.
- [ ] Legal review completed on `legal-applicability-matrix.md`, `clinic-developer-agreement-draft.md`, `data-processing-agreement-draft.md`, `patient-privacy-policy-draft.md`.
- [ ] Clinic approved retention periods for all 9 `RetentionPolicy` categories in `/privacy`.
- [ ] Clinic published active versioned Privacy Notice in `/privacy` (English / Marathi).

## C. Security & Access Checks
- [x] Confirmed production Supabase & shared Upstash keys (`RATE_LIMIT_KEY_PREFIX="prod"` + dual-prefix Lua `EVAL` verified) in `.env`.
- [ ] Verify production hosting env (e.g., Vercel) also includes `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `RATE_LIMIT_KEY_PREFIX="prod"`, and `REQUIRE_PRIVILEGED_MFA="true"`.
- [ ] Ensure `SUPER_ADMIN`, `CLINIC_ADMIN`, and `DOCTOR` accounts complete TOTP enrollment via `/mfa-enroll` on first cutover sign-in.
- [x] Verified `isVideoConsultationEnabled() === false`, `isAiClinicalEnabled() === false`, `isOnlinePaymentsEnabled() === false`.
- [x] Executed live staging JWT verification across all 8 roles (`SUPER_ADMIN`, `CLINIC_ADMIN`, `DOCTOR`, `RECEPTIONIST`, `PHARMACIST`, `LAB_TECHNICIAN`, `ACCOUNTANT`, `PATIENT`) + Clinic B + `anon`.
