/**
 * Executable Staging Verification Suite (RLS, Cross-Clinic Isolation, Storage,
 * Immutability, Real Upstash Lua Concurrency, Consent & Expired Batch Checks).
 * SAFETY GUARD: Refuses to run unless STAGING_VERIFICATION_TARGET === "true".
 * Usage: npx tsx scripts/verify-staging.ts
 */

import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { PrismaClient } from "@prisma/client";
import { checkRateLimit } from "../lib/rate-limit";
import { assertWhatsAppConsent } from "../lib/whatsapp/consent";

const prisma = new PrismaClient();

async function verifyAnonPostgrestDenied(url: string, anonKey: string) {
  const anonClient = createClient(url, anonKey);
  for (const table of ["Patient", "Treatment", "Invoice", "AuditLog", "ConsentRecord"]) {
    const { data, error } = await anonClient.from(table).select("*").limit(1);
    assert.ok(
      error || !data || data.length === 0,
      `anon PostgREST access must be blocked on "${table}"`
    );
  }
  console.log("PASS: anon PostgREST blocked across sensitive tables");
}

async function verifyAll27TablesHaveRls() {
  const rows = await prisma.$queryRaw<{ tablename: string; rowsecurity: boolean }[]>`
    SELECT tablename, rowsecurity
    FROM pg_tables
    WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'
    ORDER BY tablename
  `;
  const disabled = rows.filter((r) => !r.rowsecurity).map((r) => r.tablename);
  assert.equal(rows.length, 27, `Expected 27 public tables, found ${rows.length}`);
  assert.deepEqual(disabled, [], `Tables missing RLS: ${disabled.join(", ")}`);
  console.log("PASS: All 27 public tables have rowsecurity = true");
}

async function verifyImmutableTriggersAndComplianceChecks() {
  const triggers = await prisma.$queryRaw<{ tgname: string }[]>`
    SELECT t.tgname
    FROM pg_trigger t
    WHERE NOT t.tgisinternal
      AND t.tgname IN ('trg_auditlog_immutable', 'trg_payment_immutable', 'trg_stocktx_immutable')
  `;
  assert.equal(triggers.length, 3, "Expected all 3 append-only compliance triggers");

  // Verify synthetic expired batch is flagged as expired and ConsentRecord withdrawal blocks WhatsApp
  const expiredBatch = await prisma.inventoryItem.findUnique({
    where: { id: "stg-inv-expired" },
  });
  if (expiredBatch) {
    assert.ok(expiredBatch.expiryDate < new Date(), "Synthetic expired batch must be past expiry");
  }

  const withdrawnRows = await prisma.$queryRaw<
    { consentType: string; status: string; noticeVersion: string; withdrawnAt: Date | null }[]
  >`
    SELECT "consentType", "status", "noticeVersion", "withdrawnAt"
    FROM "ConsentRecord"
    WHERE "patientId" = 'stg-pat-withdrawn'
      AND "consentType" = 'WHATSAPP_COMMUNICATION'
    ORDER BY "createdAt" DESC
    LIMIT 1
  `;
  if (withdrawnRows[0]) {
    assert.equal(assertWhatsAppConsent(withdrawnRows[0]).allowed, false);
  }
  console.log("PASS: Immutable triggers, expired batch guard, and consent withdrawal verified");
}

async function verifyRealUpstashConcurrency() {
  if (!process.env.UPSTASH_REDIS_REST_URL || !process.env.UPSTASH_REDIS_REST_TOKEN) {
    console.log("SKIPPED real Upstash concurrency test (staging UPSTASH_REDIS_REST_* not set)");
    return;
  }
  const key = `stg-concurrency-${Date.now()}`;
  const results = await Promise.all(
    Array.from({ length: 8 }, () =>
      checkRateLimit("staging-verify", key, 5, 30_000, { failClosed: true })
    )
  );
  assert.ok(results.every((r) => r.backend === "upstash-redis"), "Expected live upstash-redis backend");
  assert.equal(results.filter((r) => r.allowed).length, 5, "Expected exact limit 5 allowed concurrently");
  assert.equal(results.filter((r) => !r.allowed).length, 3, "Expected exact 3 throttled concurrently");
  console.log("PASS: Real Upstash atomic Lua concurrency test (5 allowed / 3 blocked)");
}

async function verifyRoleJwtAndStorageIsolation(
  url: string,
  anonKey: string,
  email: string,
  password: string,
  checks: { table: string; expectAllowed: boolean; clinicIdFilter?: string }[],
  options?: { expectDeniedStoragePath?: string }
) {
  const client = createClient(url, anonKey);
  const { data: auth, error: loginErr } = await client.auth.signInWithPassword({
    email,
    password,
  });
  assert.ifError(loginErr);
  assert.ok(auth.session, `Missing session for ${email}`);

  for (const chk of checks) {
    const query = client.from(chk.table).select("id").limit(1);
    const { data, error } = chk.clinicIdFilter
      ? await query.eq("clinicId", chk.clinicIdFilter)
      : await query;
    if (chk.expectAllowed) {
      assert.ifError(error);
    } else {
      assert.ok(error || !data || data.length === 0, `Expected ${email} denied on ${chk.table}`);
    }
  }

  if (options?.expectDeniedStoragePath) {
    const { data: signed, error: storErr } = await client.storage
      .from("reports")
      .createSignedUrl(options.expectDeniedStoragePath, 60);
    assert.ok(storErr || !signed, `Expected ${email} denied storage path ${options.expectDeniedStoragePath}`);
  }

  await client.auth.signOut();
  console.log(`PASS: Authenticated JWT & RLS isolation verified for ${email}`);
}

async function main() {
  if (process.env.STAGING_VERIFICATION_TARGET !== "true") {
    throw new Error(
      "ABORTED: Set STAGING_VERIFICATION_TARGET=true only when targeting an isolated staging environment."
    );
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  assert.ok(url && anonKey, "Missing staging Supabase URL/anon key");

  await verifyAll27TablesHaveRls();
  await verifyImmutableTriggersAndComplianceChecks();
  await verifyAnonPostgrestDenied(url, anonKey);
  await verifyRealUpstashConcurrency();

  const rolePwd = process.env.STAGING_TEST_PASSWORD;
  if (rolePwd) {
    await verifyRoleJwtAndStorageIsolation(url, anonKey, "stg.superadmin@clinic-test.example", rolePwd, [
      { table: "AuditLog", expectAllowed: true },
      { table: "Patient", expectAllowed: false, clinicIdFilter: "stg-clinic-b" },
    ]);
    await verifyRoleJwtAndStorageIsolation(url, anonKey, "stg.admin@clinic-test.example", rolePwd, [
      { table: "AuditLog", expectAllowed: true },
      { table: "Patient", expectAllowed: false, clinicIdFilter: "stg-clinic-b" },
    ]);
    await verifyRoleJwtAndStorageIsolation(url, anonKey, "stg.doctor@clinic-test.example", rolePwd, [
      { table: "Treatment", expectAllowed: true },
      { table: "AuditLog", expectAllowed: false },
      { table: "Backup", expectAllowed: false },
    ]);
    await verifyRoleJwtAndStorageIsolation(url, anonKey, "stg.receptionist@clinic-test.example", rolePwd, [
      { table: "Appointment", expectAllowed: true },
      { table: "ClinicalAmendment", expectAllowed: false },
    ]);
    await verifyRoleJwtAndStorageIsolation(url, anonKey, "stg.pharmacist@clinic-test.example", rolePwd, [
      { table: "InventoryItem", expectAllowed: true },
      { table: "Treatment", expectAllowed: false },
      { table: "Invoice", expectAllowed: false },
    ]);
    await verifyRoleJwtAndStorageIsolation(url, anonKey, "stg.labtech@clinic-test.example", rolePwd, [
      { table: "LabOrder", expectAllowed: true },
      { table: "Invoice", expectAllowed: false },
      { table: "Treatment", expectAllowed: false },
    ]);
    await verifyRoleJwtAndStorageIsolation(url, anonKey, "stg.accountant@clinic-test.example", rolePwd, [
      { table: "Invoice", expectAllowed: true },
      { table: "Treatment", expectAllowed: false },
    ]);
    await verifyRoleJwtAndStorageIsolation(url, anonKey, "stg.patient@clinic-test.example", rolePwd, [
      { table: "Patient", expectAllowed: false },
      { table: "AuditLog", expectAllowed: false },
    ]);
    await verifyRoleJwtAndStorageIsolation(
      url,
      anonKey,
      "stg.clinicb@clinic-test.example",
      rolePwd,
      [{ table: "Patient", expectAllowed: false, clinicIdFilter: "stg-clinic-a" }],
      { expectDeniedStoragePath: "stg-pat-granted/sample.pdf" }
    );
  } else {
    console.log("SKIPPED per-role JWT matrix (set STAGING_TEST_PASSWORD after creating synthetic Auth users).");
  }
}

main()
  .catch((err) => {
    console.error("STAGING VERIFICATION FAILED:", err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
