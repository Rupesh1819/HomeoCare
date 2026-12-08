"use server";

import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/permissions";
import { logAudit } from "@/lib/audit";
import { getPrimaryClinic } from "@/lib/clinic";

export async function getBackups() {
  await requirePermission("backup:manage");
  const backups = await prisma.backup.findMany({
    orderBy: { startedAt: "desc" },
    take: 10,
  });

  return backups.map((b) => ({
    id: b.id,
    type: b.type,
    status: b.status,
    storagePath: b.storagePath || "-",
    sizeKb: b.sizeBytes ? Math.max(1, Math.round(Number(b.sizeBytes) / 1024)) : 0,
    startedAt: b.startedAt.toISOString(),
  }));
}

export async function generateDatabaseBackup() {
  try {
    const profile = await requirePermission("backup:manage");

    const [
      clinic,
      branches,
      patients,
      treatments,
      prescriptions,
      appointments,
      followUps,
      vitals,
      labTests,
      labOrders,
      medicalReports,
      inventory,
      invoices,
      payments,
    ] = await Promise.all([
      getPrimaryClinic(prisma, profile.clinicId),
      prisma.branch.findMany(),
      prisma.patient.findMany(),
      prisma.treatment.findMany(),
      prisma.prescription.findMany({ include: { items: true } }),
      prisma.appointment.findMany(),
      prisma.followUp.findMany(),
      prisma.vitals.findMany(),
      prisma.labTest.findMany(),
      prisma.labOrder.findMany(),
      prisma.medicalReport.findMany(),
      prisma.inventoryItem.findMany(),
      prisma.invoice.findMany(),
      prisma.payment.findMany(),
    ]);

    const serializedReports = medicalReports.map((r) => ({
      ...r,
      sizeBytes: r.sizeBytes.toString(),
    }));

    const backupData = {
      metadata: {
        exportedAt: new Date().toISOString(),
        exportedBy: `${profile.firstName} ${profile.lastName}`,
        clinicName: clinic?.name || "Clinic",
        version: "1.1",
      },
      data: {
        clinic,
        branches,
        patients,
        treatments,
        prescriptions,
        appointments,
        followUps,
        vitals,
        labTests,
        labOrders,
        medicalReports: serializedReports,
        inventory,
        invoices,
        payments,
      },
    };

    const backupJson = JSON.stringify(backupData, null, 2);
    const filename = `clinic_backup_${new Date().toISOString().split("T")[0]}.json`;

    if (clinic) {
      await prisma.backup.create({
        data: {
          clinicId: clinic.id,
          type: "MANUAL_JSON",
          status: "COMPLETED",
          storagePath: filename,
          sizeBytes: BigInt(Buffer.byteLength(backupJson, "utf8")),
          completedAt: new Date(),
        },
      });
    }

    await logAudit("SETTINGS_UPDATED", "System", profile.id, {
      action: "Database Backup Downloaded",
      filename,
    });

    return {
      success: true,
      backupJson,
      filename,
    };
  } catch (err: any) {
    console.error("Backup generation failed:", err);
    return {
      success: false,
      error: err?.message || "Failed to generate database backup.",
    };
  }
}
