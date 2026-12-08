# Third-Party Vendor & Sub-Processor Register

> **Status:** **DRAFT — DPA & DATA RESIDENCY VERIFICATION PENDING**

| Vendor / Service | Purpose in System | Patient Data Handled | Contractual / Compliance Status | Data Region / Notes |
|---|---|---|---|---|
| **Supabase** (PostgreSQL, Auth, Storage) | Primary clinic database, user auth, private `reports` file storage | Patient demographics, clinical EMR, labs, billing, audit logs | `TO BE VERIFIED` (Review Supabase DPA, encryption, backup plan & region) | `TO BE VERIFIED` |
| **Application Hosting Provider** (`Vercel` / Node Host — `TO BE VERIFIED`) | Hosts Next.js App Router SSR & Server Actions | Request routing, session cookies, transient server payloads | `TO BE VERIFIED` | `TO BE VERIFIED` (Confirm Mumbai / India region `bom1` where available) |
| **Google Fonts** (`fonts.googleapis.com` / `fonts.gstatic.com`) | Serves `Inter`, `Manrope`, `JetBrains Mono` CSS/fonts | Client IP / User-Agent only (no clinical PHI) | Reviewed in CSP allowlist | Consider self-hosting fonts to remove external font requests |
| **WhatsApp Business Cloud API (Meta)** | Planned v2 appointment/follow-up reminders | Inactive in v1 (Demo Mode logs only); v2 requires patient opt-in & non-clinical templates | **DEFERRED TO v2** | Must complete DPA & template review before enabling |
| **SMS Provider / Online Payment Gateway / AI** | Future / unconfigured features | **NOT IMPLEMENTED** in v1 | **NOT APPLICABLE (Current v1)** | Gate behind RBI PA / CDSCO / consent reviews before building |
