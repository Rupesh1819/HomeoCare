"use server";

import { createAdminClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import { requirePermission } from "@/lib/permissions";
import { getPrimaryClinic } from "@/lib/clinic";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  assertSafeStoragePath,
  buildPatientReportStorageKey,
  buildSafeStorageKey,
  validateUploadedFile,
} from "@/lib/upload-security";

export async function uploadReport(formData: FormData) {
  const currentUser = await requirePermission("report:write");
  const rate = await checkRateLimit("upload", currentUser.id, 30, 10 * 60 * 1000, {
    failClosed: true,
  });
  if (!rate.allowed) {
    return {
      success: false,
      error: `Upload rate limit reached. Try again in ${rate.retryAfterSec}s.`,
    };
  }
  const file = formData.get("file") as File;
  const patientId = formData.get("patientId") as string;
  const category = (formData.get("category") as string) || "Other";
  const uploadedBy =
    (formData.get("uploadedBy") as string) ||
    `${currentUser.firstName} ${currentUser.lastName}`;

  if (!file) {
    return { success: false, error: "No file provided" };
  }

  if (!patientId || !/^[a-zA-Z0-9_-]+$/.test(patientId)) {
    return { success: false, error: "Invalid patient selected" };
  }

  const clinic = await getPrimaryClinic(prisma, currentUser.clinicId);
  if (!clinic) {
    return { success: false, error: "Clinic context unavailable." };
  }

  const patient = await prisma.patient.findFirst({
    where: { id: patientId, clinicId: clinic.id, isArchived: false },
    select: { id: true, firstName: true, lastName: true },
  });
  if (!patient) {
    return { success: false, error: "Patient record not found." };
  }

  let validated;
  try {
    validated = await validateUploadedFile(file, { kind: "report" });
  } catch (err: any) {
    return { success: false, error: err?.message || "Invalid file upload." };
  }

  const { buffer, mimeType, canonicalExt, safeDisplayName, sizeBytes } = validated;
  const extension = canonicalExt.toUpperCase();

  // Check if Supabase keys are configured
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const isDemoMode =
    !supabaseUrl ||
    !supabaseAnonKey ||
    supabaseUrl.includes("your-project") ||
    supabaseAnonKey.includes("your-anon-key");

  if (isDemoMode) {
    // Return simulated success for demo mode
    return {
      success: true,
      demo: true,
      report: {
        name: safeDisplayName,
        patient: `${patient.firstName} ${patient.lastName}`,
        category,
        date: new Date().toLocaleDateString("en-GB", {
          day: "2-digit",
          month: "short",
          year: "numeric",
        }),
        type: extension,
      },
    };
  }

  try {
    const supabase = await createAdminClient();

    // Upload to private bucket 'reports' using safe UUID storage path
    const storagePath = buildPatientReportStorageKey(patient.id, canonicalExt);
    const { error: uploadError } = await supabase.storage
      .from("reports")
      .upload(storagePath, buffer, {
        contentType: mimeType,
        upsert: false,
      });

    if (uploadError) {
      throw uploadError;
    }

    // Save metadata in database via Prisma
    const dbReport = await prisma.medicalReport.create({
      data: {
        patientId,
        category,
        title: safeDisplayName,
        storagePath,
        mimeType,
        sizeBytes: BigInt(sizeBytes),
        uploadedBy,
      },
    });

    await logAudit("REPORT_UPLOADED", "MedicalReport", dbReport.id, {
      filename: safeDisplayName,
      category,
      patientId,
    });

    // Generate short-lived 5-minute signed URL for immediate upload confirmation preview
    const { data: signedUrlData } = await supabase.storage
      .from("reports")
      .createSignedUrl(storagePath, 300);

    return {
      success: true,
      demo: false,
      report: {
        id: dbReport.id,
        name: dbReport.title,
        patient: `${patient.firstName} ${patient.lastName}`,
        category: dbReport.category,
        date: dbReport.createdAt.toLocaleDateString("en-GB", {
          day: "2-digit",
          month: "short",
          year: "numeric",
        }),
        type: extension,
        url: signedUrlData?.signedUrl || null,
      },
    };
  } catch (err: any) {
    console.error("Upload failed:", err);
    return { success: false, error: err.message || "Upload operation failed" };
  }
}

export async function getReports(query?: string) {
  const currentUser = await requirePermission("report:read");
  const clinic = await getPrimaryClinic(prisma, currentUser.clinicId);
  if (!clinic) return [];

  const where: any = {
    patient: {
      isArchived: false,
      clinicId: clinic.id,
    },
  };

  if (query) {
    where.OR = [
      { title: { contains: query, mode: "insensitive" } },
      { category: { contains: query, mode: "insensitive" } },
      { patient: { firstName: { contains: query, mode: "insensitive" } } },
      { patient: { lastName: { contains: query, mode: "insensitive" } } },
    ];
  }

  const reports = await prisma.medicalReport.findMany({
    where,
    include: {
      patient: {
        select: {
          firstName: true,
          lastName: true,
        },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 100,
  });

  // Do not pre-sign URLs in bulk list responses; callers fetch 300s audited links via getSecureReportUrl().
  return reports.map((r) => ({
    id: r.id,
    name: r.title,
    patient: `${r.patient.firstName} ${r.patient.lastName}`,
    category: r.category,
    date: r.createdAt.toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    }),
    type: r.mimeType.split("/").pop()?.toUpperCase() || "FILE",
    url: "#",
    storagePath: r.storagePath,
  }));
}

export async function getSecureReportUrl(storagePath: string, download: boolean = false) {
  try {
    const user = await requirePermission("report:read");
    const cleanPath = assertSafeStoragePath(storagePath);

    const clinic = await getPrimaryClinic(prisma, user.clinicId);
    if (!clinic) {
      return { success: false, error: "Clinic context unavailable." };
    }

    const [reportRecord, labRecord] = await Promise.all([
      prisma.medicalReport.findFirst({
        where: {
          storagePath: cleanPath,
          patient: {
            isArchived: false,
            clinicId: clinic.id,
          },
        },
        select: { id: true, patientId: true, title: true },
      }),
      prisma.labOrder.findFirst({
        where: {
          reportStoragePath: cleanPath,
          clinicId: clinic.id,
          patient: {
            isArchived: false,
            clinicId: clinic.id,
          },
        },
        select: { id: true, patientId: true },
      }),
    ]);

    if (!reportRecord && !labRecord) {
      return { success: false, error: "Report file record not found." };
    }

    const supabase = await createAdminClient();
    const { data, error } = await supabase.storage
      .from("reports")
      .createSignedUrl(cleanPath, 300, { download });

    if (error || !data) {
      console.error("Failed to generate signed URL:", error);
      return { success: false, error: "Failed to generate secure link." };
    }

    await logAudit(
      download ? "REPORT_DOWNLOADED" : "REPORT_VIEWED",
      "MedicalReport",
      reportRecord?.id || labRecord?.id,
      {
        patientId: reportRecord?.patientId || labRecord?.patientId,
        storagePath: cleanPath,
      }
    );

    return { success: true, url: data.signedUrl };
  } catch (err: any) {
    console.error("Exception getting secure URL:", err);
    return { success: false, error: err.message };
  }
}

export async function uploadClinicLogo(formData: FormData) {
  const currentUser = await requirePermission("settings:write");
  const file = formData.get("file") as File;
  
  if (!file) {
    return { success: false, error: "No file provided" };
  }

  let validated;
  try {
    validated = await validateUploadedFile(file, { kind: "logo" });
  } catch (err: any) {
    return { success: false, error: err?.message || "Invalid logo file." };
  }

  // Check if Supabase keys are configured
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const isDemoMode =
    !supabaseUrl ||
    !supabaseAnonKey ||
    supabaseUrl.includes("your-project") ||
    supabaseAnonKey.includes("your-anon-key");

  if (isDemoMode) {
    return { success: false, error: "Cannot upload logo in demo mode. Please configure Supabase." };
  }

  try {
    const clinic = await getPrimaryClinic(prisma, currentUser.clinicId);
    if (!clinic) {
      return { success: false, error: "Clinic context unavailable." };
    }

    const supabase = await createAdminClient();

    // Upload validated image to public bucket 'public-assets' with UUID filename
    const storagePath = buildSafeStorageKey(["clinic", clinic.id], validated.canonicalExt);
    const { error: uploadError } = await supabase.storage
      .from("public-assets")
      .upload(storagePath, validated.buffer, {
        contentType: validated.mimeType,
        upsert: false,
      });

    if (uploadError) {
      throw uploadError;
    }

    // Get public URL
    const { data: publicUrlData } = supabase.storage
      .from("public-assets")
      .getPublicUrl(storagePath);
      
    const publicUrl = publicUrlData.publicUrl;

    // Update database
    await prisma.clinic.update({
      where: { id: clinic.id },
      data: { logoUrl: publicUrl },
    });
    await logAudit("SETTINGS_UPDATED", "Clinic", clinic.id, { logoUpdated: true });

    return { success: true, url: publicUrl };
  } catch (err: any) {
    console.error("Logo upload failed:", err);
    return { success: false, error: err.message || "Upload failed" };
  }
}
