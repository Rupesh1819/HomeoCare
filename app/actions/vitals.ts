"use server";

import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/permissions";
import { revalidatePath } from "next/cache";
import { logAudit } from "@/lib/audit";
import { vitalsSchema } from "@/lib/validation";

export async function addVitals(formData: FormData) {
  try {
    const profile = await requirePermission("vitals:write");

    const patientId = String(formData.get("patientId") || "").trim();
    const bp = String(formData.get("bp") || "").trim();
    const heartRateStr = String(formData.get("heartRate") || "").trim();
    const weightStr = String(formData.get("weight") || "").trim();
    const temperatureStr = String(formData.get("temperature") || "").trim();

    const parsedHeartRate = heartRateStr ? Number(heartRateStr) : null;
    const parsedWeight = weightStr ? Number(weightStr) : null;
    const parsedTemp = temperatureStr ? Number(temperatureStr) : null;

    if (
      (parsedHeartRate !== null && Number.isNaN(parsedHeartRate)) ||
      (parsedWeight !== null && Number.isNaN(parsedWeight)) ||
      (parsedTemp !== null && Number.isNaN(parsedTemp))
    ) {
      return { success: false, error: "Vitals numeric values must be valid numbers." };
    }

    const validated = vitalsSchema.safeParse({
      patientId,
      bp: bp || undefined,
      heartRate: parsedHeartRate !== null ? Math.round(parsedHeartRate) : null,
      weight: parsedWeight,
      temperature: parsedTemp,
    });

    if (!validated.success) {
      return {
        success: false,
        error: validated.error.issues[0]?.message || "Invalid vitals input.",
      };
    }

    const newVitals = await prisma.vitals.create({
      data: {
        patientId: validated.data.patientId,
        bp: validated.data.bp || null,
        heartRate: validated.data.heartRate,
        weight: validated.data.weight,
        temperature: validated.data.temperature,
        recordedBy: `${profile.firstName} ${profile.lastName}`,
      },
    });

    await logAudit("VITALS_RECORDED", "Vitals", newVitals.id, { patientId });

    const patient = await prisma.patient.findUnique({
      where: { id: patientId },
      select: { patientNumber: true },
    });
    if (patient) {
      revalidatePath(`/patients/${patient.patientNumber}`);
    }
    return { success: true, data: newVitals };
  } catch (error: any) {
    console.error("Failed to add vitals:", error);
    return { success: false, error: error.message || "Failed to add vitals" };
  }
}

export async function getLatestVitals(patientId: string) {
  try {
    await requirePermission("vitals:read");

    return await prisma.vitals.findFirst({
      where: { patientId },
      orderBy: { recordedAt: "desc" },
    });
  } catch (error) {
    console.error("Failed to fetch vitals:", error);
    return null;
  }
}
