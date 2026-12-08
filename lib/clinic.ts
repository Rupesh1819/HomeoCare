import { prisma } from "@/lib/prisma";
import type { Prisma, PrismaClient } from "@prisma/client";

type DbClient = PrismaClient | Prisma.TransactionClient;

/**
 * Resolves the single primary clinic deterministically across all server actions.
 */
export async function getPrimaryClinic(
  db: DbClient = prisma,
  preferredClinicId?: string
) {
  if (preferredClinicId) {
    const byId = await db.clinic.findUnique({
      where: { id: preferredClinicId },
      include: { branches: { orderBy: { createdAt: "asc" } } },
    });
    if (byId) return byId;
  }

  return (
    (await db.clinic.findFirst({
      where: { name: { contains: "Bhagwati", mode: "insensitive" } },
      include: { branches: { orderBy: { createdAt: "asc" } } },
    })) ||
    (await db.clinic.findFirst({
      orderBy: { createdAt: "asc" },
      include: { branches: { orderBy: { createdAt: "asc" } } },
    }))
  );
}

/**
 * Resolves the primary active branch for the clinic.
 */
export async function getPrimaryBranch(clinicId: string, db: DbClient = prisma) {
  return (
    (await db.branch.findFirst({
      where: { clinicId, isActive: true },
      orderBy: { createdAt: "asc" },
    })) ||
    (await db.branch.findFirst({
      where: { clinicId },
      orderBy: { createdAt: "asc" },
    }))
  );
}
