"use server";

import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getPrimaryClinic } from "@/lib/clinic";
import { isComplianceSchemaEnabled } from "@/lib/feature-flags";
import { requirePermission } from "@/lib/permissions";
import { logAudit } from "@/lib/audit";

export async function getClinicalAmendments(patientId: string) {
  await requirePermission("clinical:read");
  if (!isComplianceSchemaEnabled()) {
    return { migrationRequired: true, amendments: [] };
  }

  const rows = await prisma.$queryRaw<any[]>`
    SELECT a."id", a."entityType", a."entityId", a."version", a."previousData",
           a."newData", a."reason", a."createdAt",
           u."firstName" AS "authorFirst", u."lastName" AS "authorLast"
    FROM "ClinicalAmendment" a
    JOIN "User" u ON u."id" = a."amendedByUserId"
    WHERE a."patientId" = ${patientId}
    ORDER BY a."createdAt" DESC
    LIMIT 50
  `;

  return {
    migrationRequired: false,
    amendments: rows.map((r) => ({
      id: r.id,
      entityType: r.entityType,
      entityId: r.entityId,
      version: Number(r.version),
      previousData: r.previousData,
      newData: r.newData,
      reason: r.reason,
      amendedBy: `${r.authorFirst} ${r.authorLast}`,
      createdAt: new Date(r.createdAt).toISOString(),
    })),
  };
}

export async function amendTreatmentRecord(input: {
  treatmentId: string;
  diagnosis: string;
  symptoms: string;
  observations?: string;
  doctorNotes?: string;
  reason: string;
}) {
  const user = await requirePermission("clinical:amend");
  if (!isComplianceSchemaEnabled()) {
    return {
      success: false,
      error: "Clinical amendment versioning requires Migration 0001 (COMPLIANCE_DB_MIGRATED=true).",
    };
  }

  if (!input.reason || input.reason.trim().length < 5) {
    return { success: false, error: "Provide an amendment reason (min 5 characters)." };
  }

  const existing = await prisma.treatment.findUnique({
    where: { id: input.treatmentId },
    include: { patient: true },
  });
  if (!existing) {
    return { success: false, error: "Treatment record not found." };
  }

  const clinic = await getPrimaryClinic(prisma, user.clinicId);
  if (!clinic || existing.patient.clinicId !== clinic.id) {
    return { success: false, error: "Forbidden: record outside clinic boundary." };
  }

  const versionRows = await prisma.$queryRaw<{ version: number }[]>`
    SELECT COALESCE("version", 1) AS "version"
    FROM "Treatment"
    WHERE "id" = ${existing.id}
  `;
  const nextVersion = (versionRows[0]?.version ?? 1) + 1;

  const previousSnapshot = JSON.stringify({
    diagnosis: existing.diagnosis,
    symptoms: existing.symptoms,
    observations: existing.observations || "",
    doctorNotes: existing.doctorNotes || "",
  });
  const newSnapshot = JSON.stringify({
    diagnosis: input.diagnosis.trim(),
    symptoms: input.symptoms.trim(),
    observations: input.observations?.trim() || "",
    doctorNotes: input.doctorNotes?.trim() || "",
  });

  const amendId = randomUUID();

  await prisma.$transaction(async (tx) => {
    await tx.treatment.update({
      where: { id: existing.id },
      data: {
        diagnosis: input.diagnosis.trim(),
        symptoms: input.symptoms.trim(),
        observations: input.observations?.trim() || null,
        doctorNotes: input.doctorNotes?.trim() || null,
      },
    });

    await tx.$executeRaw`
      UPDATE "Treatment"
      SET "version" = ${nextVersion},
          "isAmended" = true,
          "amendedAt" = NOW(),
          "amendedByUserId" = ${user.id}
      WHERE "id" = ${existing.id}
    `;

    await tx.$executeRaw`
      INSERT INTO "ClinicalAmendment" (
        "id", "clinicId", "entityType", "entityId", "patientId",
        "version", "previousData", "newData", "reason", "amendedByUserId"
      )
      VALUES (
        ${amendId}, ${clinic.id}, 'TREATMENT', ${existing.id}, ${existing.patientId},
        ${nextVersion}, ${previousSnapshot}::jsonb, ${newSnapshot}::jsonb,
        ${input.reason.trim()}, ${user.id}
      )
    `;
  });

  await logAudit("CLINICAL_RECORD_AMENDED", "Treatment", existing.id, {
    patientId: existing.patientId,
    version: nextVersion,
    reason: input.reason.trim(),
  });

  revalidatePath(`/patients/${existing.patient.patientNumber}`);
  revalidatePath("/treatments");
  return { success: true, version: nextVersion, amendmentId: amendId };
}

export async function amendPrescriptionRecord(input: {
  prescriptionId: string;
  instructions: string;
  followUpDate?: string;
  reason: string;
}) {
  const user = await requirePermission("prescription:amend");
  if (!isComplianceSchemaEnabled()) {
    return {
      success: false,
      error: "Prescription versioning requires Migration 0001 (COMPLIANCE_DB_MIGRATED=true).",
    };
  }

  if (!input.reason || input.reason.trim().length < 5) {
    return { success: false, error: "Provide an amendment reason (min 5 characters)." };
  }

  const existing = await prisma.prescription.findUnique({
    where: { id: input.prescriptionId },
    include: { patient: true },
  });
  if (!existing) {
    return { success: false, error: "Prescription not found." };
  }

  const clinic = await getPrimaryClinic(prisma, user.clinicId);
  if (!clinic || existing.patient.clinicId !== clinic.id) {
    return { success: false, error: "Forbidden: prescription outside clinic boundary." };
  }

  const versionRows = await prisma.$queryRaw<{ version: number }[]>`
    SELECT COALESCE("version", 1) AS "version"
    FROM "Prescription"
    WHERE "id" = ${existing.id}
  `;
  const nextVersion = (versionRows[0]?.version ?? 1) + 1;

  const previousSnapshot = JSON.stringify({
    instructions: existing.instructions || "",
    followUpDate: existing.followUpDate?.toISOString() || null,
  });
  const nextFollowUp = input.followUpDate ? new Date(input.followUpDate) : null;
  const newSnapshot = JSON.stringify({
    instructions: input.instructions.trim(),
    followUpDate: nextFollowUp?.toISOString() || null,
  });

  const amendId = randomUUID();

  await prisma.$transaction(async (tx) => {
    await tx.prescription.update({
      where: { id: existing.id },
      data: {
        instructions: input.instructions.trim() || null,
        followUpDate: nextFollowUp,
      },
    });

    await tx.$executeRaw`
      UPDATE "Prescription"
      SET "version" = ${nextVersion},
          "isAmended" = true,
          "amendedAt" = NOW(),
          "amendedByUserId" = ${user.id}
      WHERE "id" = ${existing.id}
    `;

    await tx.$executeRaw`
      INSERT INTO "ClinicalAmendment" (
        "id", "clinicId", "entityType", "entityId", "patientId",
        "version", "previousData", "newData", "reason", "amendedByUserId"
      )
      VALUES (
        ${amendId}, ${clinic.id}, 'PRESCRIPTION', ${existing.id}, ${existing.patientId},
        ${nextVersion}, ${previousSnapshot}::jsonb, ${newSnapshot}::jsonb,
        ${input.reason.trim()}, ${user.id}
      )
    `;
  });

  await logAudit("PRESCRIPTION_AMENDED", "Prescription", existing.id, {
    prescriptionNo: existing.prescriptionNo,
    version: nextVersion,
    reason: input.reason.trim(),
  });

  revalidatePath(`/patients/${existing.patient.patientNumber}`);
  revalidatePath("/prescriptions");
  return { success: true, version: nextVersion, amendmentId: amendId };
}
