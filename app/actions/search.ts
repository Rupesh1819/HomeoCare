"use server";

import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/permissions";
import { getPrimaryClinic } from "@/lib/clinic";

export async function searchPatients(query: string) {
  const currentUser = await requirePermission("patient:read");
  if (!query || query.trim() === "") {
    return [];
  }
  
  const clinic = await getPrimaryClinic(prisma, currentUser.clinicId);
  if (!clinic) return [];

  const patients = await prisma.patient.findMany({
    where: {
      clinicId: clinic.id,
      isArchived: false,
      OR: [
        { firstName: { contains: query, mode: "insensitive" } },
        { lastName: { contains: query, mode: "insensitive" } },
        { patientNumber: { contains: query, mode: "insensitive" } },
        { mobile: { contains: query, mode: "insensitive" } },
      ],
    },
    take: 8,
    orderBy: {
      createdAt: "desc",
    },
  });

  return patients.map(p => ({
    id: p.patientNumber,
    dbId: p.id,
    name: `${p.firstName} ${p.lastName}`,
    patientNumber: p.patientNumber,
    mobile: p.mobile || "",
  }));
}
