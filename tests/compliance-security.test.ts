import test from "node:test";
import assert from "node:assert/strict";
import { hasPermission, ROLE_PERMISSIONS, type Permission } from "../lib/permissions";
import {
  isAiClinicalEnabled,
  isComplianceSchemaEnabled,
  isOnlinePaymentsEnabled,
  isVideoConsultationEnabled,
} from "../lib/feature-flags";
import {
  assertSafeStoragePath,
  buildLabReportStorageKey,
  buildPatientReportStorageKey,
  buildSafeStorageKey,
  MAX_LOGO_FILE_BYTES,
  MAX_REPORT_FILE_BYTES,
  validateUploadedFile,
} from "../lib/upload-security";
import {
  createPatientSchema,
  inventoryCreateSchema,
  inventoryUpdateSchema,
  staffInviteSchema,
  updatePatientSchema,
  vitalsSchema,
} from "../lib/validation";
import { checkRateLimit, hashRateLimitKey } from "../lib/rate-limit";
import {
  isMfaStepUpRequired,
  requiresPrivilegedMfaEnrollment,
} from "../lib/mfa-policy";
import { assertWhatsAppConsent } from "../lib/whatsapp/consent";
import {
  MISSING_CLINIC_CONFIG,
  sanitizeClinicDocumentMeta,
} from "../lib/pdf-metadata";
import { sendWhatsAppMessage } from "../lib/whatsapp/send";
import { buildCspHeader, generateCspNonce } from "../lib/csp";
import { isPublicAppRoute, PENDING_CLINIC_PLACEHOLDER } from "../lib/public-routes";

test("RBAC: PATIENT role has zero staff permissions", () => {
  const perms = Object.values(ROLE_PERMISSIONS).flat() as Permission[];
  const uniquePerms = Array.from(new Set(perms));
  for (const p of uniquePerms) {
    assert.equal(hasPermission("PATIENT", p), false, `PATIENT must not have ${p}`);
  }
});

test("RBAC: Least privilege per clinical & operational staff role", () => {
  assert.equal(hasPermission("LAB_TECHNICIAN", "lab:order_write"), true);
  assert.equal(hasPermission("LAB_TECHNICIAN", "clinical:write"), false);
  assert.equal(hasPermission("LAB_TECHNICIAN", "billing:read"), false);
  assert.equal(hasPermission("LAB_TECHNICIAN", "inventory:dispense"), false);

  assert.equal(hasPermission("PHARMACIST", "inventory:dispense"), true);
  assert.equal(hasPermission("PHARMACIST", "patient:read"), false);
  assert.equal(hasPermission("PHARMACIST", "clinical:write"), false);
  assert.equal(hasPermission("PHARMACIST", "billing:write"), false);

  assert.equal(hasPermission("RECEPTIONIST", "patient:write"), true);
  assert.equal(hasPermission("RECEPTIONIST", "clinical:write"), false);
  assert.equal(hasPermission("RECEPTIONIST", "prescription:amend"), false);
  assert.equal(hasPermission("RECEPTIONIST", "staff:manage"), false);

  assert.equal(hasPermission("ACCOUNTANT", "billing:refund"), true);
  assert.equal(hasPermission("ACCOUNTANT", "clinical:write"), false);
  assert.equal(hasPermission("ACCOUNTANT", "staff:manage"), false);

  assert.equal(hasPermission("DOCTOR", "clinical:amend"), true);
  assert.equal(hasPermission("DOCTOR", "prescription:delete"), true);
  assert.equal(hasPermission("DOCTOR", "appointment:delete"), true);
  assert.equal(hasPermission("DOCTOR", "staff:manage"), false);
  assert.equal(hasPermission("DOCTOR", "audit:read"), false);

  assert.equal(hasPermission("RECEPTIONIST", "appointment:delete"), true);
  assert.equal(hasPermission("RECEPTIONIST", "prescription:delete"), false);
  assert.equal(hasPermission("PHARMACIST", "prescription:delete"), false);
  assert.equal(hasPermission("ACCOUNTANT", "appointment:delete"), false);

  // Only SUPER_ADMIN can delete patient records or pending lab orders
  assert.equal(hasPermission("SUPER_ADMIN", "patient:archive"), true);
  assert.equal(hasPermission("SUPER_ADMIN", "lab:order_delete"), true);
  for (const role of [
    "CLINIC_ADMIN",
    "DOCTOR",
    "RECEPTIONIST",
    "ACCOUNTANT",
    "LAB_TECHNICIAN",
    "PHARMACIST",
    "PATIENT",
  ] as const) {
    assert.equal(hasPermission(role, "patient:archive"), false, `${role} must not have patient:archive`);
    assert.equal(hasPermission(role, "lab:order_delete"), false, `${role} must not have lab:order_delete`);
  }
});

test("Feature flags keep Video, AI, Online Payments & un-migrated schema gated", () => {
  assert.equal(isVideoConsultationEnabled(), false);
  assert.equal(isAiClinicalEnabled(), false);
  assert.equal(isOnlinePaymentsEnabled(), false);
  assert.equal(isComplianceSchemaEnabled(), false);
});

test("Upload security accepts valid PDF/PNG magic bytes and rejects disguised/oversized payloads", async () => {
  const validPdfBytes = new TextEncoder().encode("%PDF-1.7\nvalid");
  const pdfFile = new File([validPdfBytes], "../evil/report.pdf", {
    type: "application/pdf",
  });
  const validated = await validateUploadedFile(pdfFile, { kind: "report" });
  assert.equal(validated.canonicalExt, "pdf");
  assert.equal(validated.mimeType, "application/pdf");

  const safeKey = buildSafeStorageKey(["pat_123"], validated.canonicalExt);
  assert.match(safeKey, /^pat_123\/\d+_[0-9a-f-]+\.pdf$/);
  assert.equal(safeKey.includes(".."), false);

  // Disguised HTML pretending to be PDF
  const fakePdf = new File([new TextEncoder().encode("<script>alert(1)</script>")], "xss.pdf", {
    type: "application/pdf",
  });
  await assert.rejects(
    () => validateUploadedFile(fakePdf, { kind: "report" }),
    /does not match/i
  );

  // SVG upload blocked for logos
  const svgLogo = new File([new TextEncoder().encode("<svg></svg>")], "logo.svg", {
    type: "image/svg+xml",
  });
  await assert.rejects(
    () => validateUploadedFile(svgLogo, { kind: "logo" }),
    /Unsupported file type/i
  );

  // Empty & oversized check
  const emptyFile = new File([], "empty.pdf", { type: "application/pdf" });
  await assert.rejects(() => validateUploadedFile(emptyFile, { kind: "report" }), /empty/i);

  const hugeBuf = new Uint8Array(MAX_LOGO_FILE_BYTES + 10);
  hugeBuf.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const hugeLogo = new File([hugeBuf], "big.png", { type: "image/png" });
  await assert.rejects(() => validateUploadedFile(hugeLogo, { kind: "logo" }), /maximum/i);
  assert.equal(MAX_REPORT_FILE_BYTES, 10 * 1024 * 1024);
});

test("Storage key builders & path validator reject malicious patientIds, clinicIds, and prefix spoofing", () => {
  // Valid keys adhere to policy folder layout
  assert.match(
    buildPatientReportStorageKey("pat_123", "pdf"),
    /^pat_123\/\d+_[0-9a-f-]+\.pdf$/
  );
  assert.match(
    buildLabReportStorageKey("pat_123", "png"),
    /^lab-reports\/pat_123\/\d+_[0-9a-f-]+\.png$/
  );

  // Malicious patientIds & reserved prefix spoofing
  for (const badId of [
    "",
    "../other-clinic",
    "pat/../../other",
    "pat\\evil",
    "lab-reports",
    "clinic",
    "public-assets",
    "pat%2e%2e",
    "pat 123",
  ]) {
    assert.throws(
      () => buildPatientReportStorageKey(badId, "pdf"),
      /Invalid/,
      `Expected rejection for patientId="${badId}"`
    );
    assert.throws(
      () => buildLabReportStorageKey(badId, "pdf"),
      /Invalid/,
      `Expected rejection for lab patientId="${badId}"`
    );
  }

  // Malicious clinicIds
  for (const badClinic of ["", "../clinic-b", "clinic/a", "clinic b"]) {
    assert.throws(
      () => buildSafeStorageKey(["clinic", badClinic], "png"),
      /Invalid/,
      `Expected rejection for clinicId="${badClinic}"`
    );
  }

  // Malicious path traversal & folder-prefix spoofing
  assert.equal(assertSafeStoragePath("pat_1/file.pdf"), "pat_1/file.pdf");
  assert.equal(assertSafeStoragePath("lab-reports/pat_1/file.pdf"), "lab-reports/pat_1/file.pdf");
  for (const badPath of [
    "../other/file.pdf",
    "/etc/passwd",
    "a\\b.pdf",
    "pat_1/../../secret.pdf",
    "pat_1/sub/dir/extra/file.pdf",
    "pat_1/file.pdf?token=steal",
    "pat_1/%2e%2e/file.pdf",
    "pat_1/",
    "single_segment.pdf",
  ]) {
    assert.throws(
      () => assertSafeStoragePath(badPath),
      /Invalid/,
      `Expected assertSafeStoragePath rejection for "${badPath}"`
    );
  }
});

test("Validation schemas block mass assignment, weak passwords & bad vitals", () => {
  const validPt = createPatientSchema.parse({
    firstName: "Aarav",
    lastName: "Patil",
    gender: "MALE",
    mobile: "+91 9876543210",
  });
  assert.equal(validPt.firstName, "Aarav");

  const strippedUpdate = updatePatientSchema.parse({
    firstName: "Aarav",
    isArchived: true,
    clinicId: "other-clinic",
    accountUserId: "hijack",
  } as any);
  assert.equal((strippedUpdate as any).isArchived, undefined);
  assert.equal((strippedUpdate as any).clinicId, undefined);
  assert.equal((strippedUpdate as any).accountUserId, undefined);

  assert.equal(
    vitalsSchema.safeParse({
      patientId: "p1",
      bp: "120/80",
      heartRate: 72,
      weight: 68.5,
      temperature: 98.6,
    }).success,
    true
  );
  assert.equal(
    vitalsSchema.safeParse({
      patientId: "p1",
      bp: "invalid",
      heartRate: 900,
      weight: null,
      temperature: null,
    }).success,
    false
  );

  const strippedInv = inventoryUpdateSchema.parse({
    medicineName: "Belladonna",
    quantity: 99999,
  } as any);
  assert.equal((strippedInv as any).quantity, undefined);

  assert.equal(
    inventoryCreateSchema.safeParse({
      medicineName: "Arnica",
      potency: "200C",
      manufacturer: "SBL",
      batchNumber: "B100",
      quantity: -5,
      expiryDate: "2027-01-01",
      unitCost: 40,
    }).success,
    false
  );

  assert.equal(
    staffInviteSchema.safeParse({
      firstName: "Test",
      lastName: "User",
      email: "test@clinic.in",
      password: "123",
      role: "DOCTOR",
    }).success,
    false
  );
  assert.equal(
    staffInviteSchema.safeParse({
      firstName: "Test",
      lastName: "User",
      email: "test@clinic.in",
      password: "StrongPassword!1",
      role: "SUPER_ADMIN",
    }).success,
    false
  );
});

test("Rate limiter throttles excessive attempts cleanly & isolates environment prefixes", async () => {
  const rawEmail = `doctor.${Date.now()}@clinic.example`;
  const prevPrefix = process.env.RATE_LIMIT_KEY_PREFIX;
  const prevUrl = process.env.UPSTASH_REDIS_REST_URL;
  const prevToken = process.env.UPSTASH_REDIS_REST_TOKEN;
  try {
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;

    process.env.RATE_LIMIT_KEY_PREFIX = "stg";
    const stgHashed = hashRateLimitKey("login", rawEmail);
    assert.equal(stgHashed.includes("@"), false, "Hashed rate-limit key must not expose plaintext email");
    assert.match(stgHashed, /^clinic:rl:stg:login:[0-9a-f]{32}$/);

    process.env.RATE_LIMIT_KEY_PREFIX = "prod";
    const prodHashed = hashRateLimitKey("login", rawEmail);
    assert.match(prodHashed, /^clinic:rl:prod:login:[0-9a-f]{32}$/);
    assert.notEqual(stgHashed, prodHashed, "Staging and production keys must never collide");

    const scope = "test-login";
    const key = `127.0.0.1:${rawEmail}`;
    for (let i = 0; i < 5; i++) {
      const res = await checkRateLimit(scope, key, 5, 60_000);
      assert.equal(res.allowed, true);
      assert.equal(res.backend, "in-memory");
    }
    const blocked = await checkRateLimit(scope, key, 5, 60_000);
    assert.equal(blocked.allowed, false);
    assert.ok(blocked.retryAfterSec >= 1);

    // Exhausting "prod" prefix must NOT block the identical scope/key on "stg" prefix
    process.env.RATE_LIMIT_KEY_PREFIX = "stg";
    const stgFresh = await checkRateLimit(scope, key, 5, 60_000);
    assert.equal(stgFresh.allowed, true);
  } finally {
    if (prevPrefix === undefined) delete process.env.RATE_LIMIT_KEY_PREFIX;
    else process.env.RATE_LIMIT_KEY_PREFIX = prevPrefix;
    if (prevUrl === undefined) delete process.env.UPSTASH_REDIS_REST_URL;
    else process.env.UPSTASH_REDIS_REST_URL = prevUrl;
    if (prevToken === undefined) delete process.env.UPSTASH_REDIS_REST_TOKEN;
    else process.env.UPSTASH_REDIS_REST_TOKEN = prevToken;
  }
});

test("Rate limiter uses atomic Lua EVAL, handles concurrency/window expiry, and fails closed cleanly", async () => {
  const prevUrl = process.env.UPSTASH_REDIS_REST_URL;
  const prevToken = process.env.UPSTASH_REDIS_REST_TOKEN;
  const prevFailClosed = process.env.FAIL_CLOSED_RATE_LIMIT;
  const prevNodeEnv = process.env.NODE_ENV;
  const origFetch = globalThis.fetch;

  try {
    // 1. Missing Upstash credentials in production must fail closed (no in-memory fallback)
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";

    const missingProdRes = await checkRateLimit("login", "prod-user", 5, 60_000, {
      failClosed: true,
    });
    assert.equal(missingProdRes.allowed, false);
    assert.equal(missingProdRes.backend, "fail-closed");
    assert.equal(missingProdRes.unavailable, true);

    // 2. Expiration and window reset check (short window in local mode)
    (process.env as Record<string, string | undefined>).NODE_ENV = prevNodeEnv || "test";
    const winKey = `win-${Date.now()}`;
    assert.equal((await checkRateLimit("reset-test", winKey, 1, 45)).allowed, true);
    assert.equal((await checkRateLimit("reset-test", winKey, 1, 45)).allowed, false);
    await new Promise((r) => setTimeout(r, 70));
    assert.equal((await checkRateLimit("reset-test", winKey, 1, 45)).allowed, true);

    // 3. Atomic Upstash Lua EVAL mock with concurrent requests at boundary
    process.env.UPSTASH_REDIS_REST_URL = "https://mock-upstash.example.com";
    process.env.UPSTASH_REDIS_REST_TOKEN = "mock-token";

    const counters = new Map<string, { count: number; expiresAt: number }>();
    let observedCmd = "";
    globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
      const cmd = JSON.parse(String(init?.body || "[]"));
      observedCmd = cmd[0];
      const key = String(cmd[3]);
      const ttl = Number(cmd[4]);
      const now = Date.now();
      let entry = counters.get(key);
      if (!entry || entry.expiresAt <= now) {
        entry = { count: 0, expiresAt: now + ttl };
      }
      entry.count += 1;
      counters.set(key, entry);
      return new Response(
        JSON.stringify({ result: [entry.count, Math.max(1, entry.expiresAt - now)] }),
        { status: 200 }
      );
    }) as typeof fetch;

    const concurrentResults = await Promise.all(
      Array.from({ length: 10 }, () =>
        checkRateLimit("login", "concurrent-user", 5, 60_000, { failClosed: true })
      )
    );
    assert.equal(observedCmd, "EVAL");
    assert.equal(concurrentResults.filter((r) => r.allowed).length, 5);
    assert.equal(concurrentResults.filter((r) => !r.allowed).length, 5);
    assert.ok(concurrentResults.every((r) => r.backend === "upstash-redis"));

    // 4. Redis HTTP / script errors fail closed instead of disabling limits
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ error: "ERR script timeout" }), { status: 200 })) as typeof fetch;
    const scriptErrRes = await checkRateLimit("login", "user-err", 5, 60_000, { failClosed: true });
    assert.equal(scriptErrRes.allowed, false);
    assert.equal(scriptErrRes.backend, "fail-closed");
    assert.equal(scriptErrRes.unavailable, true);

    globalThis.fetch = (async () => {
      throw new Error("ECONNREFUSED");
    }) as typeof fetch;
    const failedClosed = await checkRateLimit("login", "user-1", 5, 60_000, { failClosed: true });
    assert.equal(failedClosed.allowed, false);
    assert.equal(failedClosed.backend, "fail-closed");
    assert.equal(failedClosed.unavailable, true);
  } finally {
    globalThis.fetch = origFetch;
    if (prevUrl === undefined) delete process.env.UPSTASH_REDIS_REST_URL;
    else process.env.UPSTASH_REDIS_REST_URL = prevUrl;
    if (prevToken === undefined) delete process.env.UPSTASH_REDIS_REST_TOKEN;
    else process.env.UPSTASH_REDIS_REST_TOKEN = prevToken;
    if (prevFailClosed === undefined) delete process.env.FAIL_CLOSED_RATE_LIMIT;
    else process.env.FAIL_CLOSED_RATE_LIMIT = prevFailClosed;
    if (prevNodeEnv === undefined) delete (process.env as Record<string, string | undefined>).NODE_ENV;
    else (process.env as Record<string, string | undefined>).NODE_ENV = prevNodeEnv;
  }
});

test("MFA policy blocks AAL1 sessions when AAL2 step-up is required and requires privileged MFA by default in production", () => {
  assert.equal(isMfaStepUpRequired("aal1", "aal2"), true);
  assert.equal(isMfaStepUpRequired(null, "aal2"), true);
  assert.equal(isMfaStepUpRequired("aal2", "aal2"), false);
  assert.equal(isMfaStepUpRequired("aal1", "aal1"), false);

  const prevFlag = process.env.REQUIRE_PRIVILEGED_MFA;
  const prevNodeEnv = process.env.NODE_ENV;
  try {
    delete process.env.REQUIRE_PRIVILEGED_MFA;
    (process.env as Record<string, string | undefined>).NODE_ENV = "test";
    assert.equal(requiresPrivilegedMfaEnrollment("SUPER_ADMIN"), false);

    // Production defaults privileged roles to require MFA even if flag is unset
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    assert.equal(requiresPrivilegedMfaEnrollment("SUPER_ADMIN"), true);
    assert.equal(requiresPrivilegedMfaEnrollment("CLINIC_ADMIN"), true);
    assert.equal(requiresPrivilegedMfaEnrollment("DOCTOR"), true);
    assert.equal(requiresPrivilegedMfaEnrollment("RECEPTIONIST"), false);

    (process.env as Record<string, string | undefined>).NODE_ENV = "test";
    process.env.REQUIRE_PRIVILEGED_MFA = "true";
    assert.equal(requiresPrivilegedMfaEnrollment("SUPER_ADMIN"), true);
    assert.equal(requiresPrivilegedMfaEnrollment("CLINIC_ADMIN"), true);
    assert.equal(requiresPrivilegedMfaEnrollment("DOCTOR"), true);
    assert.equal(requiresPrivilegedMfaEnrollment("RECEPTIONIST"), false);
  } finally {
    if (prevFlag === undefined) delete process.env.REQUIRE_PRIVILEGED_MFA;
    else process.env.REQUIRE_PRIVILEGED_MFA = prevFlag;
    if (prevNodeEnv === undefined) delete (process.env as Record<string, string | undefined>).NODE_ENV;
    else (process.env as Record<string, string | undefined>).NODE_ENV = prevNodeEnv;
  }
});

test("WhatsApp transport never reports simulated success when Cloud API credentials are missing", async () => {
  const prevToken = process.env.WHATSAPP_ACCESS_TOKEN;
  const prevPhone = process.env.WHATSAPP_PHONE_NUMBER_ID;
  try {
    delete process.env.WHATSAPP_ACCESS_TOKEN;
    delete process.env.WHATSAPP_PHONE_NUMBER_ID;
    const res = await sendWhatsAppMessage({
      to: "+910000000000",
      template: "followup_notice",
      parameters: ["Test", "Today"],
    });
    assert.equal(res.success, false);
    assert.equal(res.demo, true);
  } finally {
    if (prevToken !== undefined) process.env.WHATSAPP_ACCESS_TOKEN = prevToken;
    if (prevPhone !== undefined) process.env.WHATSAPP_PHONE_NUMBER_ID = prevPhone;
  }
});

test("WhatsApp consent guard enforces active GRANTED consent and blocks missing/withdrawn/declined states", () => {
  assert.equal(assertWhatsAppConsent(null).allowed, false);
  assert.equal(assertWhatsAppConsent(null).status, "MISSING");

  assert.equal(
    assertWhatsAppConsent({
      consentType: "WHATSAPP_COMMUNICATION",
      status: "WITHDRAWN",
      noticeVersion: "2026-01",
      withdrawnAt: new Date(),
    }).allowed,
    false
  );

  // Stale status string with withdrawnAt timestamp must still be blocked
  assert.equal(
    assertWhatsAppConsent({
      consentType: "WHATSAPP_COMMUNICATION",
      status: "GRANTED",
      noticeVersion: "2026-01",
      withdrawnAt: new Date(),
    }).allowed,
    false
  );

  assert.equal(
    assertWhatsAppConsent({
      consentType: "DATA_PROCESSING",
      status: "GRANTED",
      noticeVersion: "2026-01",
    }).allowed,
    false
  );

  const granted = assertWhatsAppConsent({
    consentType: "WHATSAPP_COMMUNICATION",
    status: "GRANTED",
    noticeVersion: "2026-05",
  });
  assert.equal(granted.allowed, true);
  assert.equal(granted.noticeVersion, "2026-05");
});

test("Document metadata sanitization never falls back to hardcoded clinic or doctor identities", () => {
  const emptyMeta = sanitizeClinicDocumentMeta({});
  const combined = JSON.stringify(emptyMeta);

  assert.equal(combined.includes("Bhagwati"), false);
  assert.equal(combined.includes("Navgaon"), false);
  assert.equal(combined.includes("Takpire"), false);
  assert.equal(combined.includes("25705"), false);
  assert.equal(combined.includes("27AABCH1842F1Z8"), false);
  assert.equal(combined.includes("9404981492"), false);
  assert.equal(emptyMeta.doctorReg, MISSING_CLINIC_CONFIG);
  assert.equal(emptyMeta.gstin, "");
  assert.deepEqual(emptyMeta.doctorDegrees, []);

  const configured = sanitizeClinicDocumentMeta({
    clinicName: "Verified Clinic",
    branchName: "Central Branch",
    clinicPhone: "+91 9000000001",
    clinicAddress: "123 Wellness Way",
    timings: "10 AM - 6 PM",
    gstin: "27ABCDE1234F1Z5",
    doctorName: "Dr. A. Clinician",
    doctorReg: "MCIM-99999",
    doctorDegrees: ["B.H.M.S."],
  });
  assert.equal(configured.clinicName, "Verified Clinic");
  assert.equal(configured.doctorReg, "MCIM-99999");
  assert.deepEqual(configured.doctorDegrees, ["B.H.M.S."]);
});

test("CSP nonce pipeline generates unique nonces and omits unsafe-inline from script-src", () => {
  const n1 = generateCspNonce();
  const n2 = generateCspNonce();
  assert.ok(n1.length >= 16);
  assert.notEqual(n1, n2);

  const prodPolicy = buildCspHeader(n1, true);
  const scriptDirective = prodPolicy
    .split(";")
    .map((s) => s.trim())
    .find((s) => s.startsWith("script-src"));

  assert.ok(scriptDirective, "Production CSP must define script-src");
  assert.ok(scriptDirective.includes(`'nonce-${n1}'`));
  assert.ok(scriptDirective.includes("'strict-dynamic'"));
  assert.equal(scriptDirective.includes("'unsafe-inline'"), false);
  assert.equal(scriptDirective.includes("'unsafe-eval'"), false);

  const devPolicy = buildCspHeader(n1, false);
  assert.ok(devPolicy.includes("'unsafe-eval'"));
});

test("Public privacy route is unauthenticated while internal governance & patient routes remain protected", () => {
  assert.equal(isPublicAppRoute("/privacy-policy"), true);
  assert.equal(isPublicAppRoute("/login"), true);
  assert.equal(isPublicAppRoute("/auth/callback"), true);

  assert.equal(isPublicAppRoute("/privacy"), false);
  assert.equal(isPublicAppRoute("/mfa-enroll"), false);
  assert.equal(isPublicAppRoute("/patients"), false);
  assert.equal(isPublicAppRoute("/settings"), false);
  assert.equal(isPublicAppRoute("/"), false);
  assert.equal(PENDING_CLINIC_PLACEHOLDER, "PENDING CLINIC INPUT");
});
