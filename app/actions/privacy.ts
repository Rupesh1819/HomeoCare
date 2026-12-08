"use server";

import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getPrimaryClinic } from "@/lib/clinic";
import { isComplianceSchemaEnabled } from "@/lib/feature-flags";
import { requirePermission } from "@/lib/permissions";
import { logAudit } from "@/lib/audit";
import { z } from "zod";

export type ConsentTypeValue =
  | "DATA_PROCESSING"
  | "MEDICAL_TREATMENT"
  | "WHATSAPP_COMMUNICATION"
  | "SMS_COMMUNICATION"
  | "TELEMEDICINE_VIDEO"
  | "AI_ASSISTANCE";

export type LegalBasisValue =
  | "CONSENT"
  | "MEDICAL_CARE"
  | "LEGAL_OBLIGATION"
  | "LEGITIMATE_USE";

export type RightsRequestTypeValue =
  | "ACCESS"
  | "CORRECTION"
  | "ERASURE"
  | "WITHDRAWAL"
  | "GRIEVANCE";

const DEFAULT_RETENTION_CATEGORIES = [
  {
    recordCategory: "PATIENT_PROFILE",
    retentionPeriodLabel: "PENDING CLINIC INPUT",
    retentionDays: null as number | null,
    legalBasisNote: "Clinic owner & legal counsel to set retention under DPDP Act / clinical care.",
    approvedByClinic: false,
  },
  {
    recordCategory: "MEDICAL_RECORDS",
    retentionPeriodLabel: "PENDING CLINIC INPUT",
    retentionDays: null,
    legalBasisNote: "Verify applicable Maharashtra / NMC / Homeopathy clinical retention rules.",
    approvedByClinic: false,
  },
  {
    recordCategory: "PRESCRIPTIONS",
    retentionPeriodLabel: "PENDING CLINIC INPUT",
    retentionDays: null,
    legalBasisNote: "Preserve prescription history per Drugs & Cosmetics / medical council guidance.",
    approvedByClinic: false,
  },
  {
    recordCategory: "LAB_REPORTS",
    retentionPeriodLabel: "PENDING CLINIC INPUT",
    retentionDays: null,
    legalBasisNote: "Diagnostic records attached to patient medical history.",
    approvedByClinic: false,
  },
  {
    recordCategory: "INVOICES",
    retentionPeriodLabel: "PENDING CLINIC INPUT",
    retentionDays: null,
    legalBasisNote: "Consult CA regarding GST & Income Tax accounting retention periods.",
    approvedByClinic: false,
  },
  {
    recordCategory: "PAYMENTS",
    retentionPeriodLabel: "PENDING CLINIC INPUT",
    retentionDays: null,
    legalBasisNote: "Immutable payment ledger; confirm tax/audit retention period.",
    approvedByClinic: false,
  },
  {
    recordCategory: "AUDIT_LOGS",
    retentionPeriodLabel: "180 Days Minimum Baseline (TO BE VERIFIED)",
    retentionDays: 180,
    legalBasisNote: "CERT-In Directions, 2022 rolling 180-day security log baseline; confirm final term.",
    approvedByClinic: false,
  },
  {
    recordCategory: "CONSENT_RECORDS",
    retentionPeriodLabel: "PENDING CLINIC INPUT",
    retentionDays: null,
    legalBasisNote: "Retain proof of consent/withdrawal for statutory defense window.",
    approvedByClinic: false,
  },
  {
    recordCategory: "TEMP_FILES",
    retentionPeriodLabel: "PENDING CLINIC INPUT",
    retentionDays: null,
    legalBasisNote: "Short-lived temporary exports/uploads cleanup schedule.",
    approvedByClinic: false,
  },
];

const privacyNoticeSchema = z.object({
  version: z.string().trim().min(1, "Version is required.").max(32),
  title: z.string().trim().min(3, "Title is required.").max(150),
  language: z.enum(["en", "mr", "hi"]).default("en"),
  summary: z.string().trim().min(10, "Summary is required.").max(600),
  contentMarkdown: z.string().trim().min(20, "Privacy notice body is required.").max(15000),
  activate: z.boolean().default(true),
});

const consentInputSchema = z.object({
  patientId: z.string().trim().min(1, "Patient ID is required."),
  consentType: z.enum([
    "DATA_PROCESSING",
    "MEDICAL_TREATMENT",
    "WHATSAPP_COMMUNICATION",
    "SMS_COMMUNICATION",
    "TELEMEDICINE_VIDEO",
    "AI_ASSISTANCE",
  ]),
  noticeVersion: z.string().trim().min(1).max(32).default("v1.0-DRAFT"),
  legalBasis: z
    .enum(["CONSENT", "MEDICAL_CARE", "LEGAL_OBLIGATION", "LEGITIMATE_USE"])
    .default("CONSENT"),
  status: z.enum(["GRANTED", "DECLINED"]),
  collectionMethod: z.string().trim().min(1).max(60).default("IN_CLINIC_STAFF"),
  guardianName: z.string().trim().max(120).optional(),
  guardianRelation: z.string().trim().max(60).optional(),
  evidenceNote: z.string().trim().max(400).optional(),
});

const rightsRequestSchema = z.object({
  patientId: z.string().trim().min(1, "Patient is required."),
  requestType: z.enum(["ACCESS", "CORRECTION", "ERASURE", "WITHDRAWAL", "GRIEVANCE"]),
  description: z.string().trim().min(5, "Describe the request clearly.").max(2000),
  requestedBy: z.string().trim().min(2, "Requester name is required.").max(120),
});

export async function getPrivacyCenterData(patientId?: string) {
  const user = await requirePermission("privacy:read");
  const clinic = await getPrimaryClinic(prisma, user.clinicId);

  if (!clinic) {
    return {
      migrationRequired: true,
      clinicId: "",
      clinicName: "Clinic",
      notices: [],
      consents: [],
      rightsRequests: [],
      retentionPolicies: DEFAULT_RETENTION_CATEGORIES,
    };
  }

  if (!isComplianceSchemaEnabled()) {
    return {
      migrationRequired: true,
      clinicId: clinic.id,
      clinicName: clinic.name,
      notices: [],
      consents: [],
      rightsRequests: [],
      retentionPolicies: DEFAULT_RETENTION_CATEGORIES,
    };
  }

  const [notices, consents, rightsRequests, retentionRows] = await Promise.all([
    prisma.$queryRaw<any[]>`
      SELECT "id", "version", "title", "language", "summary", "contentMarkdown", "isActive", "effectiveFrom", "createdAt"
      FROM "PrivacyNotice"
      WHERE "clinicId" = ${clinic.id}
      ORDER BY "createdAt" DESC
      LIMIT 25
    `,
    patientId
      ? prisma.$queryRaw<any[]>`
          SELECT c."id", c."patientId", p."firstName", p."lastName", p."patientNumber",
                 c."consentType", c."noticeVersion", c."legalBasis", c."status",
                 c."collectionMethod", c."grantedAt", c."withdrawnAt", c."guardianName",
                 c."guardianRelation", c."evidenceNote", c."createdAt"
          FROM "ConsentRecord" c
          JOIN "Patient" p ON p."id" = c."patientId"
          WHERE c."clinicId" = ${clinic.id} AND c."patientId" = ${patientId}
          ORDER BY c."createdAt" DESC
          LIMIT 50
        `
      : prisma.$queryRaw<any[]>`
          SELECT c."id", c."patientId", p."firstName", p."lastName", p."patientNumber",
                 c."consentType", c."noticeVersion", c."legalBasis", c."status",
                 c."collectionMethod", c."grantedAt", c."withdrawnAt", c."guardianName",
                 c."guardianRelation", c."evidenceNote", c."createdAt"
          FROM "ConsentRecord" c
          JOIN "Patient" p ON p."id" = c."patientId"
          WHERE c."clinicId" = ${clinic.id}
          ORDER BY c."createdAt" DESC
          LIMIT 100
        `,
    patientId
      ? prisma.$queryRaw<any[]>`
          SELECT r."id", r."patientId", p."firstName", p."lastName", p."patientNumber",
                 r."requestType", r."status", r."description", r."retentionCheckNote",
                 r."resolutionSummary", r."requestedBy", r."requestedAt", r."resolvedAt"
          FROM "PatientRightsRequest" r
          JOIN "Patient" p ON p."id" = r."patientId"
          WHERE r."clinicId" = ${clinic.id} AND r."patientId" = ${patientId}
          ORDER BY r."requestedAt" DESC
          LIMIT 100
        `
      : prisma.$queryRaw<any[]>`
          SELECT r."id", r."patientId", p."firstName", p."lastName", p."patientNumber",
                 r."requestType", r."status", r."description", r."retentionCheckNote",
                 r."resolutionSummary", r."requestedBy", r."requestedAt", r."resolvedAt"
          FROM "PatientRightsRequest" r
          JOIN "Patient" p ON p."id" = r."patientId"
          WHERE r."clinicId" = ${clinic.id}
          ORDER BY r."requestedAt" DESC
          LIMIT 100
        `,
    prisma.$queryRaw<any[]>`
      SELECT "id", "recordCategory", "retentionPeriodLabel", "retentionDays", "legalBasisNote", "approvedByClinic", "approvedAt"
      FROM "RetentionPolicy"
      WHERE "clinicId" = ${clinic.id}
      ORDER BY "recordCategory" ASC
    `,
  ]);

  const mappedPolicies = DEFAULT_RETENTION_CATEGORIES.map((def) => {
    const found = retentionRows.find((r) => r.recordCategory === def.recordCategory);
    return found
      ? {
          recordCategory: found.recordCategory,
          retentionPeriodLabel: found.retentionPeriodLabel,
          retentionDays: found.retentionDays,
          legalBasisNote: found.legalBasisNote,
          approvedByClinic: Boolean(found.approvedByClinic),
          approvedAt: found.approvedAt ? new Date(found.approvedAt).toISOString() : null,
        }
      : def;
  });

  return {
    migrationRequired: false,
    clinicId: clinic.id,
    clinicName: clinic.name,
    notices: notices.map((n) => ({
      id: n.id,
      version: n.version,
      title: n.title,
      language: n.language,
      summary: n.summary,
      contentMarkdown: n.contentMarkdown,
      isActive: Boolean(n.isActive),
      effectiveFrom: new Date(n.effectiveFrom).toISOString(),
    })),
    consents: consents.map((c) => ({
      id: c.id,
      patientId: c.patientId,
      patientName: `${c.firstName} ${c.lastName}`,
      patientNumber: c.patientNumber,
      consentType: c.consentType,
      noticeVersion: c.noticeVersion,
      legalBasis: c.legalBasis,
      status: c.status,
      collectionMethod: c.collectionMethod,
      grantedAt: c.grantedAt ? new Date(c.grantedAt).toISOString() : null,
      withdrawnAt: c.withdrawnAt ? new Date(c.withdrawnAt).toISOString() : null,
      guardianName: c.guardianName || "",
      guardianRelation: c.guardianRelation || "",
      evidenceNote: c.evidenceNote || "",
    })),
    rightsRequests: rightsRequests
      .filter((r) => !patientId || r.patientId === patientId)
      .map((r) => ({
        id: r.id,
        patientId: r.patientId,
        patientName: `${r.firstName} ${r.lastName}`,
        patientNumber: r.patientNumber,
        requestType: r.requestType,
        status: r.status,
        description: r.description,
        retentionCheckNote: r.retentionCheckNote || "",
        resolutionSummary: r.resolutionSummary || "",
        requestedBy: r.requestedBy,
        requestedAt: new Date(r.requestedAt).toISOString(),
        resolvedAt: r.resolvedAt ? new Date(r.resolvedAt).toISOString() : null,
      })),
    retentionPolicies: mappedPolicies,
  };
}

export async function publishPrivacyNotice(input: {
  version: string;
  title: string;
  language: "en" | "mr" | "hi";
  summary: string;
  contentMarkdown: string;
  activate?: boolean;
}) {
  const user = await requirePermission("settings:write");
  if (!isComplianceSchemaEnabled()) {
    return {
      success: false,
      error: "Database migration 0001 is pending approval. Enable COMPLIANCE_DB_MIGRATED=true after applying migrations.",
    };
  }

  const parsed = privacyNoticeSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message || "Invalid notice payload." };
  }

  const clinic = await getPrimaryClinic(prisma, user.clinicId);
  if (!clinic) return { success: false, error: "Primary clinic not found." };

  const id = randomUUID();
  const data = parsed.data;

  if (data.activate) {
    await prisma.$executeRaw`
      UPDATE "PrivacyNotice"
      SET "isActive" = false
      WHERE "clinicId" = ${clinic.id} AND "language" = ${data.language}
    `;
  }

  await prisma.$executeRaw`
    INSERT INTO "PrivacyNotice" ("id", "clinicId", "version", "title", "language", "summary", "contentMarkdown", "isActive", "effectiveFrom", "approvedByUserId", "approvedAt")
    VALUES (${id}, ${clinic.id}, ${data.version}, ${data.title}, ${data.language}, ${data.summary}, ${data.contentMarkdown}, ${data.activate}, NOW(), ${user.id}, NOW())
  `;

  await logAudit("PRIVACY_NOTICE_PUBLISHED", "PrivacyNotice", id, {
    version: data.version,
    language: data.language,
    isActive: data.activate,
  });

  revalidatePath("/privacy");
  return { success: true, id };
}

export async function recordPatientConsent(input: {
  patientId: string;
  consentType: ConsentTypeValue;
  noticeVersion?: string;
  legalBasis?: LegalBasisValue;
  status: "GRANTED" | "DECLINED";
  collectionMethod?: string;
  guardianName?: string;
  guardianRelation?: string;
  evidenceNote?: string;
}) {
  const user = await requirePermission("privacy:manage");
  const parsed = consentInputSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message || "Invalid consent payload." };
  }

  const patient = await prisma.patient.findFirst({
    where: { id: parsed.data.patientId, isArchived: false },
    select: { id: true, clinicId: true, patientNumber: true },
  });
  if (!patient) {
    return { success: false, error: "Active patient record not found." };
  }

  if (!isComplianceSchemaEnabled()) {
    await logAudit("CONSENT_RECORD_STAGED", "Patient", patient.id, {
      consentType: parsed.data.consentType,
      status: parsed.data.status,
      noticeVersion: parsed.data.noticeVersion,
      legalBasis: parsed.data.legalBasis,
      collectionMethod: parsed.data.collectionMethod,
      migrationPending: true,
    });
    return {
      success: true,
      migrationPending: true,
      message: "Consent decision audited; full ConsentRecord table will populate after migration 0001.",
    };
  }

  const id = randomUUID();
  const grantedAt = parsed.data.status === "GRANTED" ? new Date() : null;

  await prisma.$executeRaw`
    INSERT INTO "ConsentRecord" (
      "id", "clinicId", "patientId", "consentType", "noticeVersion", "legalBasis",
      "status", "collectionMethod", "grantedAt", "recordedByUserId",
      "guardianName", "guardianRelation", "evidenceNote"
    )
    VALUES (
      ${id}, ${patient.clinicId}, ${patient.id}, ${parsed.data.consentType},
      ${parsed.data.noticeVersion}, ${parsed.data.legalBasis}, ${parsed.data.status},
      ${parsed.data.collectionMethod}, ${grantedAt}, ${user.id},
      ${parsed.data.guardianName || null}, ${parsed.data.guardianRelation || null},
      ${parsed.data.evidenceNote || null}
    )
  `;

  await logAudit(
    parsed.data.status === "GRANTED" ? "CONSENT_GRANTED" : "CONSENT_DECLINED",
    "ConsentRecord",
    id,
    {
      patientId: patient.id,
      consentType: parsed.data.consentType,
      noticeVersion: parsed.data.noticeVersion,
    }
  );

  revalidatePath("/privacy");
  revalidatePath(`/patients/${patient.patientNumber}`);
  return { success: true, id };
}

export async function withdrawPatientConsent(
  consentId: string,
  reason?: string
) {
  await requirePermission("privacy:manage");
  if (!isComplianceSchemaEnabled()) {
    return {
      success: false,
      error: "Consent withdrawal requires Migration 0001 (COMPLIANCE_DB_MIGRATED=true).",
    };
  }

  const rows = await prisma.$queryRaw<any[]>`
    SELECT "id", "patientId", "consentType"
    FROM "ConsentRecord"
    WHERE "id" = ${consentId}
    LIMIT 1
  `;
  const existing = rows[0];
  if (!existing) {
    return { success: false, error: "Consent record not found." };
  }

  await prisma.$executeRaw`
    UPDATE "ConsentRecord"
    SET "status" = 'WITHDRAWN',
        "withdrawnAt" = NOW(),
        "evidenceNote" = COALESCE(${reason || null}, "evidenceNote"),
        "updatedAt" = NOW()
    WHERE "id" = ${consentId}
  `;

  await logAudit("CONSENT_WITHDRAWN", "ConsentRecord", consentId, {
    patientId: existing.patientId,
    consentType: existing.consentType,
    reason: reason || "Patient requested withdrawal",
  });

  revalidatePath("/privacy");
  return { success: true };
}

export async function submitPatientRightsRequest(input: {
  patientId: string;
  requestType: RightsRequestTypeValue;
  description: string;
  requestedBy: string;
}) {
  const user = await requirePermission("privacy:manage");
  if (!isComplianceSchemaEnabled()) {
    return {
      success: false,
      error: "Patient rights tracking requires Migration 0001 (COMPLIANCE_DB_MIGRATED=true).",
    };
  }

  const parsed = rightsRequestSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message || "Invalid request." };
  }

  const patient = await prisma.patient.findFirst({
    where: { id: parsed.data.patientId, isArchived: false },
    select: { id: true, clinicId: true, patientNumber: true },
  });
  if (!patient) return { success: false, error: "Patient record not found." };

  const id = randomUUID();
  await prisma.$executeRaw`
    INSERT INTO "PatientRightsRequest" (
      "id", "clinicId", "patientId", "requestType", "status",
      "description", "requestedBy", "assignedToUserId"
    )
    VALUES (
      ${id}, ${patient.clinicId}, ${patient.id}, ${parsed.data.requestType},
      'SUBMITTED', ${parsed.data.description}, ${parsed.data.requestedBy}, ${user.id}
    )
  `;

  await logAudit("PATIENT_RIGHTS_REQUEST_CREATED", "PatientRightsRequest", id, {
    patientId: patient.id,
    requestType: parsed.data.requestType,
  });

  revalidatePath("/privacy");
  revalidatePath(`/patients/${patient.patientNumber}`);
  return { success: true, id };
}

export async function resolvePatientRightsRequest(input: {
  requestId: string;
  status: "IN_REVIEW" | "FULFILLED" | "REJECTED_RETENTION_REQUIRED" | "CLOSED";
  retentionCheckNote: string;
  resolutionSummary: string;
}) {
  await requirePermission("privacy:manage");
  if (!isComplianceSchemaEnabled()) {
    return {
      success: false,
      error: "Rights request updates require Migration 0001 (COMPLIANCE_DB_MIGRATED=true).",
    };
  }

  if (!input.retentionCheckNote.trim()) {
    return {
      success: false,
      error: "Statutory/clinical retention check note is required before updating status.",
    };
  }

  const resolvedAt =
    input.status === "FULFILLED" ||
    input.status === "REJECTED_RETENTION_REQUIRED" ||
    input.status === "CLOSED"
      ? new Date()
      : null;

  // IMPORTANT: Erasure requests NEVER auto-delete clinical/billing records.
  await prisma.$executeRaw`
    UPDATE "PatientRightsRequest"
    SET "status" = ${input.status},
        "retentionCheckNote" = ${input.retentionCheckNote.trim()},
        "resolutionSummary" = ${input.resolutionSummary.trim()},
        "resolvedAt" = ${resolvedAt},
        "updatedAt" = NOW()
    WHERE "id" = ${input.requestId}
  `;

  await logAudit("PATIENT_RIGHTS_REQUEST_UPDATED", "PatientRightsRequest", input.requestId, {
    status: input.status,
  });

  revalidatePath("/privacy");
  return { success: true };
}

export async function upsertRetentionPolicy(input: {
  recordCategory: string;
  retentionPeriodLabel: string;
  retentionDays?: number | null;
  legalBasisNote: string;
  approvedByClinic: boolean;
}) {
  const user = await requirePermission("settings:write");
  if (!isComplianceSchemaEnabled()) {
    return {
      success: false,
      error: "Retention configuration requires Migration 0001 (COMPLIANCE_DB_MIGRATED=true).",
    };
  }

  const clinic = await getPrimaryClinic(prisma, user.clinicId);
  if (!clinic) return { success: false, error: "Clinic not found." };

  const id = randomUUID();
  const approvedAt = input.approvedByClinic ? new Date() : null;
  const approvedBy = input.approvedByClinic ? user.id : null;

  await prisma.$executeRaw`
    INSERT INTO "RetentionPolicy" (
      "id", "clinicId", "recordCategory", "retentionPeriodLabel",
      "retentionDays", "legalBasisNote", "approvedByClinic", "approvedByUserId", "approvedAt"
    )
    VALUES (
      ${id}, ${clinic.id}, ${input.recordCategory}, ${input.retentionPeriodLabel.trim()},
      ${input.retentionDays ?? null}, ${input.legalBasisNote.trim()},
      ${input.approvedByClinic}, ${approvedBy}, ${approvedAt}
    )
    ON CONFLICT ("clinicId", "recordCategory") DO UPDATE SET
      "retentionPeriodLabel" = EXCLUDED."retentionPeriodLabel",
      "retentionDays" = EXCLUDED."retentionDays",
      "legalBasisNote" = EXCLUDED."legalBasisNote",
      "approvedByClinic" = EXCLUDED."approvedByClinic",
      "approvedByUserId" = EXCLUDED."approvedByUserId",
      "approvedAt" = EXCLUDED."approvedAt",
      "updatedAt" = NOW()
  `;

  await logAudit("RETENTION_POLICY_UPDATED", "RetentionPolicy", input.recordCategory, {
    approvedByClinic: input.approvedByClinic,
    retentionPeriodLabel: input.retentionPeriodLabel,
  });

  revalidatePath("/privacy");
  return { success: true };
}
