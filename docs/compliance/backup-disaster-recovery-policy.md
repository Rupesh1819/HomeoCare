# Backup & Disaster Recovery Policy — Bhagwati Clinic

> **Status:** **DRAFT — UNVERIFIED INFRASTRUCTURE PARAMETERS MARKED `TO BE VERIFIED`**

## 1. Current Infrastructure Parameters (Clinic / Developer To Verify)
- **Supabase Project Region:** `TO BE VERIFIED` (Check Supabase Dashboard -> Project Settings -> General; India jurisdiction preferred for healthcare & CERT-In alignment)
- **Supabase Subscription Plan:** `TO BE VERIFIED` (Free vs Pro — Pro required for automated daily managed backups / PITR)
- **Automated Backup Frequency:** `TO BE VERIFIED`
- **Point-in-Time Recovery (PITR):** `TO BE VERIFIED`
- **Backup Encryption at Rest & Transit:** `TO BE VERIFIED` (Supabase managed PostgreSQL disk encryption + TLS; manual Settings `.json` export is plaintext and requires local AES/OS BitLocker protection if downloaded)
- **Backup Retention Period:** `TO BE VERIFIED`
- **Storage Bucket (`reports`) Backup / Sync Strategy:** `TO BE VERIFIED` (PostgreSQL `pg_dump` does NOT back up Supabase Storage files! Separate object replication/download script required before production GO)
- **Log Storage & Residency (`180 days`):** `TO BE VERIFIED` (`AuditLog` lives in Supabase PostgreSQL; verify Supabase Auth/Edge log retention vs export archival)

## 2. Clinic-Approved Recovery Objectives
- **Recovery Point Objective (RPO):** `[TO BE VERIFIED — PENDING CLINIC APPROVAL, e.g. <= 24h or PITR minutes]`
- **Recovery Time Objective (RTO):** `[TO BE VERIFIED — PENDING CLINIC APPROVAL, e.g. <= 4 hours]`

## 3. Mandatory Pre-Migration & Recovery Testing Rules
1. Never apply migrations without taking and verifying a `pg_dump` backup + Storage manifest first.
2. Perform a complete database + Storage restoration drill in an **isolated staging Supabase project** before marking recovery verified.
3. Restore capability in application UI is `NOT IMPLEMENTED`; database restores must use verified PostgreSQL restoration (`pg_restore` / Supabase PITR) performed by an authorized administrator.
