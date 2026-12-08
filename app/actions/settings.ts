"use server";

import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { logAudit } from "@/lib/audit";
import { getCurrentUser } from "@/lib/auth";
import { isComplianceSchemaEnabled } from "@/lib/feature-flags";
import { requirePermission } from "@/lib/permissions";
import { getPrimaryClinic } from "@/lib/clinic";

export async function getAdminProfile() {
  const currentUser = await getCurrentUser();
  if (!currentUser) {
    throw new Error("Unauthorized: Please sign in.");
  }

  return {
    id: currentUser.id,
    firstName: currentUser.firstName,
    lastName: currentUser.lastName,
    email: currentUser.email,
    mobile: currentUser.mobile,
    role: currentUser.role,
  };
}

export async function updateAdminProfile(data: {
  id: string;
  firstName: string;
  lastName: string;
  mobile: string;
}) {
  const currentUser = await requirePermission("settings:read");
  if (!data.id) throw new Error("No user ID provided.");

  if (
    data.id !== currentUser.id &&
    currentUser.role !== "SUPER_ADMIN" &&
    currentUser.role !== "CLINIC_ADMIN"
  ) {
    throw new Error("Forbidden: You can only update your own profile.");
  }

  await prisma.user.update({
    where: { id: data.id },
    data: {
      firstName: data.firstName,
      lastName: data.lastName,
      mobile: data.mobile,
    },
  });

  await logAudit("PROFILE_UPDATED", "User", data.id, {
    name: `${data.firstName} ${data.lastName}`,
  });

  revalidatePath("/settings");
  revalidatePath("/");
  return { success: true };
}

export async function getClinicSettings() {
  const currentUser = await requirePermission("settings:read");

  let clinic = await getPrimaryClinic(prisma, currentUser.clinicId);

  if (!clinic) {
    clinic = await prisma.clinic.create({
      data: {
        name: "Bhagwati Clinic",
        timezone: "Asia/Kolkata",
        language: "en",
        branches: {
          create: {
            name: "Main Clinic",
            code: "MAIN-01",
          },
        },
      },
      include: {
        branches: true,
      },
    });
  }

  let complianceFields: {
    grievanceOfficerName: string;
    grievanceOfficerEmail: string;
    grievanceOfficerPhone: string;
    operatingHours: string;
    clinicalAddress: string;
    sacCode: string;
    videoConsultationEnabled: boolean;
  } = {
    grievanceOfficerName: "",
    grievanceOfficerEmail: "",
    grievanceOfficerPhone: "",
    operatingHours: "",
    clinicalAddress: "",
    sacCode: "9993",
    videoConsultationEnabled: false,
  };

  if (isComplianceSchemaEnabled()) {
    try {
      const rows = await prisma.$queryRaw<any[]>`
        SELECT "grievanceOfficerName", "grievanceOfficerEmail", "grievanceOfficerPhone",
               "operatingHours", "clinicalAddress", "sacCode", "videoConsultationEnabled"
        FROM "Clinic"
        WHERE "id" = ${clinic.id}
        LIMIT 1
      `;
      if (rows[0]) {
        complianceFields = {
          grievanceOfficerName: rows[0].grievanceOfficerName || "",
          grievanceOfficerEmail: rows[0].grievanceOfficerEmail || "",
          grievanceOfficerPhone: rows[0].grievanceOfficerPhone || "",
          operatingHours: rows[0].operatingHours || "",
          clinicalAddress: rows[0].clinicalAddress || "",
          sacCode: rows[0].sacCode || "9993",
          videoConsultationEnabled: Boolean(rows[0].videoConsultationEnabled),
        };
      }
    } catch (err) {
      console.error("Failed reading compliance clinic columns:", err);
    }
  }

  return {
    id: clinic.id,
    name: clinic.name,
    registrationNumber: clinic.registrationNumber || "",
    gstin: clinic.gstin || "",
    phone: clinic.phone || "",
    email: clinic.email || "",
    logoUrl: clinic.logoUrl || "",
    language: clinic.language,
    branchName: clinic.branches[0]?.name || "Main Clinic",
    branchCity: clinic.branches[0]?.city || "",
    branchState: clinic.branches[0]?.state || "Maharashtra",
    branchAddress:
      complianceFields.clinicalAddress || clinic.branches[0]?.address || "",
    grievanceOfficerName: complianceFields.grievanceOfficerName,
    grievanceOfficerEmail: complianceFields.grievanceOfficerEmail,
    grievanceOfficerPhone: complianceFields.grievanceOfficerPhone,
    operatingHours: complianceFields.operatingHours,
    clinicalAddress: complianceFields.clinicalAddress,
    sacCode: complianceFields.sacCode,
    videoConsultationEnabled: complianceFields.videoConsultationEnabled,
  };
}

export async function updateClinicSettings(data: {
  name: string;
  registrationNumber: string;
  gstin: string;
  phone: string;
  email: string;
  language: string;
  clinicalAddress?: string;
  operatingHours?: string;
  grievanceOfficerName?: string;
  grievanceOfficerEmail?: string;
  grievanceOfficerPhone?: string;
  sacCode?: string;
}) {
  const currentUser = await requirePermission("settings:write");

  const clinic = await getPrimaryClinic(prisma, currentUser.clinicId);
  if (!clinic) {
    throw new Error("No clinic found to update.");
  }

  await prisma.clinic.update({
    where: { id: clinic.id },
    data: {
      name: data.name,
      registrationNumber: data.registrationNumber || null,
      gstin: data.gstin || null,
      phone: data.phone || null,
      email: data.email || null,
      language: data.language,
    },
  });

  if (isComplianceSchemaEnabled()) {
    await prisma.$executeRaw`
      UPDATE "Clinic"
      SET "clinicalAddress" = ${data.clinicalAddress?.trim() || null},
          "operatingHours" = ${data.operatingHours?.trim() || null},
          "grievanceOfficerName" = ${data.grievanceOfficerName?.trim() || null},
          "grievanceOfficerEmail" = ${data.grievanceOfficerEmail?.trim() || null},
          "grievanceOfficerPhone" = ${data.grievanceOfficerPhone?.trim() || null},
          "sacCode" = ${data.sacCode?.trim() || "9993"}
      WHERE "id" = ${clinic.id}
    `;
  }

  await logAudit("SETTINGS_UPDATED", "Clinic", clinic.id, { name: data.name });

  revalidatePath("/settings");
  revalidatePath("/prescriptions");
  revalidatePath("/treatments");
  revalidatePath("/");
  return { success: true };
}

export async function getUserNotificationPreferences() {
  const user = await requirePermission("settings:read");
  const defaults = {
    appointments: true,
    followUps: true,
    labReports: true,
    lowStock: true,
  };

  if (!isComplianceSchemaEnabled()) {
    return { migrationRequired: true, prefs: defaults };
  }

  try {
    const rows = await prisma.$queryRaw<{ notificationPreferences: any }[]>`
      SELECT "notificationPreferences"
      FROM "User"
      WHERE "id" = ${user.id}
      LIMIT 1
    `;
    const raw = rows[0]?.notificationPreferences;
    if (raw && typeof raw === "object") {
      return {
        migrationRequired: false,
        prefs: {
          appointments: raw.appointments !== false,
          followUps: raw.followUps !== false,
          labReports: raw.labReports !== false,
          lowStock: raw.lowStock !== false,
        },
      };
    }
  } catch (err) {
    console.error("Failed reading notification preferences:", err);
  }
  return { migrationRequired: false, prefs: defaults };
}

export async function updateUserNotificationPreferences(prefs: {
  appointments: boolean;
  followUps: boolean;
  labReports: boolean;
  lowStock: boolean;
}) {
  const user = await requirePermission("settings:read");
  if (!isComplianceSchemaEnabled()) {
    return {
      success: false,
      error: "Persisting preferences requires Migration 0001 (COMPLIANCE_DB_MIGRATED=true).",
    };
  }

  const json = JSON.stringify({
    appointments: Boolean(prefs.appointments),
    followUps: Boolean(prefs.followUps),
    labReports: Boolean(prefs.labReports),
    lowStock: Boolean(prefs.lowStock),
  });

  await prisma.$executeRaw`
    UPDATE "User"
    SET "notificationPreferences" = ${json}::jsonb
    WHERE "id" = ${user.id}
  `;

  await logAudit("NOTIFICATION_PREFS_UPDATED", "User", user.id, prefs);
  revalidatePath("/settings");
  return { success: true };
}

export async function getBranches() {
  const currentUser = await requirePermission("settings:read");
  const clinic = await getPrimaryClinic(prisma, currentUser.clinicId);
  if (!clinic) return [];

  const branches = await prisma.branch.findMany({
    where: { clinicId: clinic.id },
    orderBy: { createdAt: "asc" },
  });

  return branches.map((b) => ({
    id: b.id,
    name: b.name,
    code: b.code,
    phone: b.phone || "",
    email: b.email || "",
    address: b.address || "",
    city: b.city || "",
    state: b.state || "",
    postalCode: b.postalCode || "",
    isActive: b.isActive,
  }));
}

export async function createBranch(data: {
  name: string;
  code: string;
  phone?: string;
  email?: string;
  address?: string;
  city?: string;
  state?: string;
  postalCode?: string;
}) {
  const currentUser = await requirePermission("settings:write");
  const clinic = await getPrimaryClinic(prisma, currentUser.clinicId);
  if (!clinic) throw new Error("No clinic found.");
  if (!data.name.trim() || !data.code.trim()) {
    throw new Error("Branch name and code are required.");
  }

  const branch = await prisma.branch.create({
    data: {
      clinicId: clinic.id,
      name: data.name.trim(),
      code: data.code.trim().toUpperCase(),
      phone: data.phone?.trim() || null,
      email: data.email?.trim() || null,
      address: data.address?.trim() || null,
      city: data.city?.trim() || null,
      state: data.state?.trim() || null,
      postalCode: data.postalCode?.trim() || null,
      isActive: true,
    },
  });

  await logAudit("BRANCH_CREATED", "Branch", branch.id, {
    name: branch.name,
    code: branch.code,
  });

  revalidatePath("/settings");
  revalidatePath("/");
  return { id: branch.id, name: branch.name, code: branch.code };
}

export async function updateBranch(
  id: string,
  data: {
    name: string;
    phone?: string;
    email?: string;
    address?: string;
    city?: string;
    state?: string;
    postalCode?: string;
    isActive?: boolean;
  }
) {
  await requirePermission("settings:write");
  const branch = await prisma.branch.update({
    where: { id },
    data: {
      name: data.name.trim(),
      phone: data.phone?.trim() || null,
      email: data.email?.trim() || null,
      address: data.address?.trim() || null,
      city: data.city?.trim() || null,
      state: data.state?.trim() || null,
      postalCode: data.postalCode?.trim() || null,
      ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
    },
  });

  await logAudit("BRANCH_UPDATED", "Branch", branch.id, { name: branch.name });

  revalidatePath("/settings");
  revalidatePath("/");
  return { id: branch.id, name: branch.name };
}

export async function getIntegrationStatus() {
  await requirePermission("settings:read");
  const [recentMessages, unreadAlerts] = await Promise.all([
    prisma.notification.findMany({
      orderBy: { createdAt: "desc" },
      take: 10,
    }),
    prisma.alert.count({ where: { read: false } }),
  ]);

  return {
    whatsappConfigured: Boolean(
      process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID
    ),
    smsConfigured: Boolean(process.env.SMS_PROVIDER_API_KEY),
    unreadAlerts,
    recentMessages: recentMessages.map((m) => ({
      id: m.id,
      recipient: m.recipient,
      channel: m.channel,
      template: m.template,
      status: m.status,
      createdAt: m.createdAt.toISOString(),
    })),
  };
}
