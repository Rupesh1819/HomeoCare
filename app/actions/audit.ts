"use server";

import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import { requirePermission, type Permission } from "@/lib/permissions";

const EXPORT_MODULE_PERMISSION: Record<string, Permission> = {
  Patient: "patient:read",
  Invoice: "billing:read",
  Prescription: "prescription:read",
  Treatment: "clinical:read",
  LabOrder: "lab:order_read",
  MedicineBatch: "inventory:read",
  AuditLog: "audit:read",
};

export async function recordExportAudit(input: {
  format: "PDF" | "CSV" | "PRINT";
  module: keyof typeof EXPORT_MODULE_PERMISSION;
  count?: number;
  entityId?: string;
}) {
  const permission = EXPORT_MODULE_PERMISSION[input.module];
  if (!permission) {
    throw new Error("Unsupported export module.");
  }
  const currentUser = await requirePermission(permission);
  await logAudit(`DATA_EXPORT_${input.format}`, input.module, input.entityId || currentUser.clinicId, {
    format: input.format,
    module: input.module,
    recordCount: typeof input.count === "number" ? input.count : 1,
  });
  return { success: true };
}

export async function getAuditLogs() {
  await requirePermission("audit:read");

  const logs = await prisma.auditLog.findMany({
    include: {
      user: {
        select: {
          firstName: true,
          lastName: true,
          role: true,
          email: true,
        },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 100,
  });

  return logs.map((log) => ({
    id: log.id,
    action: log.action,
    entity: log.entity,
    entityId: log.entityId || "-",
    metadata: log.metadata,
    user: log.user ? `${log.user.firstName} ${log.user.lastName}` : "System",
    userRole: log.user?.role || "SYSTEM",
    userEmail: log.user?.email || "-",
    timestamp: log.createdAt.toISOString(),
  }));
}
