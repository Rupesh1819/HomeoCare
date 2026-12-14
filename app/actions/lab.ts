"use server";

import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { logAudit, logAuditNonBlocking } from "@/lib/audit";
import { createAdminClient } from "@/lib/supabase/server";
import { requirePermission } from "@/lib/permissions";
import { getPrimaryClinic } from "@/lib/clinic";
import { buildLabReportStorageKey, validateUploadedFile } from "@/lib/upload-security";
import { labTestCreateSchema, labTestUpdateSchema } from "@/lib/validation";

export type LabTestInput = {
  name: string;
  category: string;
  price: number;
  description?: string;
  active?: boolean;
};

const DEFAULT_LAB_TESTS = [
  { name: "CBC (Complete Blood Count)", category: "Blood Tests", price: 250, description: "Includes RBC, WBC, Hemoglobin, Platelets & differential counts" },
  { name: "Blood Sugar Fasting", category: "Blood Tests", price: 150, description: "Fasting plasma glucose test (8-10 hours fasting required)" },
  { name: "HbA1c", category: "Blood Tests", price: 450, description: "Glycated Hemoglobin test for 3-month average blood sugar" },
  { name: "LFT (Liver Function Test)", category: "Blood Tests", price: 600, description: "Bilirubin, SGOT, SGPT, Alkaline Phosphatase, Protein" },
  { name: "KFT (Kidney Function Test)", category: "Blood Tests", price: 550, description: "Serum Creatinine, Blood Urea, Uric Acid, Electrolytes" },
  { name: "Thyroid Profile (T3, T4, TSH)", category: "Blood Tests", price: 500, description: "Total T3, Total T4, and Thyroid Stimulating Hormone" },
  { name: "Urine Routine & Microscopy", category: "Urine Tests", price: 120, description: "Physical, chemical, and microscopic urine analysis" },
  { name: "X-Ray Chest PA View", category: "Radiology", price: 350, description: "Standard Chest Radiograph PA View" },
  { name: "ECG 12 Lead", category: "Cardiology", price: 300, description: "Resting 12-lead Electrocardiogram" },
];

export async function seedDefaultLabTests() {
  await requirePermission("lab:catalog");
  const clinic = await getPrimaryClinic();
  if (!clinic) throw new Error("No clinic found.");

  const existingCount = await prisma.labTest.count();
  if (existingCount > 0) return { seeded: 0 };

  for (const test of DEFAULT_LAB_TESTS) {
    await prisma.labTest.create({
      data: {
        clinicId: clinic.id,
        name: test.name,
        category: test.category,
        price: test.price,
        description: test.description,
        active: true,
      },
    });
  }

  revalidatePath("/lab-master");
  revalidatePath("/prescriptions");
  return { seeded: DEFAULT_LAB_TESTS.length };
}

export async function getLabTests(category?: string) {
  await requirePermission("lab:catalog");

  const where: any = {};
  if (category && category !== "All") {
    where.category = category;
  }

  const tests = await prisma.labTest.findMany({
    where,
    orderBy: [{ category: "asc" }, { name: "asc" }],
  });

  return tests.map((t) => ({
    id: t.id,
    name: t.name,
    category: t.category,
    price: Number(t.price),
    description: t.description || "",
    active: t.active,
    createdAt: t.createdAt.toISOString(),
  }));
}

export async function createLabTest(data: LabTestInput) {
  await requirePermission("lab:catalog");
  const parsed = labTestCreateSchema.safeParse(data);
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message || "Invalid lab test input.");
  }

  const clinic = await getPrimaryClinic();
  if (!clinic) throw new Error("No clinic found.");

  const labTest = await prisma.labTest.create({
    data: {
      clinicId: clinic.id,
      name: parsed.data.name,
      category: parsed.data.category,
      price: parsed.data.price,
      description: parsed.data.description,
      active: parsed.data.active ?? true,
    },
  });

  await logAudit("LAB_TEST_CREATED", "LabTest", labTest.id, { name: labTest.name, price: parsed.data.price });

  revalidatePath("/lab-master");
  revalidatePath("/prescriptions");
  return {
    id: labTest.id,
    name: labTest.name,
    category: labTest.category,
    price: Number(labTest.price),
    description: labTest.description || "",
    active: labTest.active,
  };
}

export async function updateLabTest(id: string, data: Partial<LabTestInput>) {
  await requirePermission("lab:catalog");
  const parsed = labTestUpdateSchema.safeParse(data);
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message || "Invalid lab test update.");
  }

  const labTest = await prisma.labTest.update({
    where: { id },
    data: {
      ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
      ...(parsed.data.category !== undefined ? { category: parsed.data.category } : {}),
      ...(parsed.data.price !== undefined ? { price: parsed.data.price } : {}),
      ...(parsed.data.description !== undefined ? { description: parsed.data.description } : {}),
      ...(parsed.data.active !== undefined ? { active: parsed.data.active } : {}),
    },
  });

  await logAudit("LAB_TEST_UPDATED", "LabTest", labTest.id, { name: labTest.name });

  revalidatePath("/lab-master");
  revalidatePath("/prescriptions");
  return {
    id: labTest.id,
    name: labTest.name,
    category: labTest.category,
    price: Number(labTest.price),
    description: labTest.description || "",
    active: labTest.active,
  };
}

export async function deleteLabTest(id: string) {
  await requirePermission("lab:catalog");
  const linkedOrders = await prisma.labOrder.count({
    where: { labTestId: id },
  });
  if (linkedOrders > 0) {
    await prisma.labTest.update({
      where: { id },
      data: { active: false },
    });
    await logAudit("LAB_TEST_DEACTIVATED", "LabTest", id, { linkedOrders });
    revalidatePath("/lab-master");
    revalidatePath("/prescriptions");
    return;
  }

  await prisma.labTest.delete({
    where: { id },
  });

  await logAudit("LAB_TEST_DELETED", "LabTest", id, {});

  revalidatePath("/lab-master");
  revalidatePath("/prescriptions");
}

export async function toggleLabTestStatus(id: string, active: boolean) {
  await requirePermission("lab:catalog");
  await prisma.labTest.update({
    where: { id },
    data: { active },
  });

  revalidatePath("/lab-master");
  revalidatePath("/prescriptions");
}

export async function getLabOrders(filters?: {
  status?: string;
  search?: string;
  todayOnly?: boolean;
}) {
  const currentUser = await requirePermission("lab:order_read");

  const where: any = {
    clinicId: currentUser.clinicId,
    patient: { isArchived: false },
  };

  if (filters?.status && filters.status !== "ALL") {
    where.status = filters.status;
  }

  if (filters?.todayOnly) {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const endOfDay = new Date();
    endOfDay.setHours(23, 59, 59, 999);
    where.orderedAt = { gte: startOfDay, lte: endOfDay };
  }

  if (filters?.search) {
    const s = filters.search.trim();
    where.OR = [
      { patient: { firstName: { contains: s, mode: "insensitive" } } },
      { patient: { lastName: { contains: s, mode: "insensitive" } } },
      { patient: { patientNumber: { contains: s, mode: "insensitive" } } },
      { patient: { mobile: { contains: s, mode: "insensitive" } } },
      { labTest: { name: { contains: s, mode: "insensitive" } } },
      { doctor: { firstName: { contains: s, mode: "insensitive" } } },
      { doctor: { lastName: { contains: s, mode: "insensitive" } } },
      { prescription: { prescriptionNo: { contains: s, mode: "insensitive" } } },
    ];
  }

  const orders = await prisma.labOrder.findMany({
    where,
    select: {
      id: true,
      patientId: true,
      status: true,
      notes: true,
      reportUrl: true,
      reportStoragePath: true,
      uploadedBy: true,
      orderedAt: true,
      completedAt: true,
      patient: {
        select: {
          firstName: true,
          lastName: true,
          patientNumber: true,
          mobile: true,
        },
      },
      doctor: {
        select: {
          firstName: true,
          lastName: true,
        },
      },
      labTest: {
        select: {
          name: true,
          category: true,
          price: true,
        },
      },
      prescription: {
        select: {
          prescriptionNo: true,
        },
      },
    },
    orderBy: { orderedAt: "desc" },
    take: 100,
  });

  const result = orders.map((o) => ({
    id: o.id,
    patientId: o.patientId,
    patientName: `${o.patient.firstName} ${o.patient.lastName}`,
    patientNumber: o.patient.patientNumber,
    mobile: o.patient.mobile,
    doctorName: `Dr. ${o.doctor.firstName} ${o.doctor.lastName}`,
    testName: o.labTest.name,
    category: o.labTest.category,
    price: Number(o.labTest.price),
    prescriptionNo: o.prescription?.prescriptionNo || `VISIT-${o.id.slice(-6).toUpperCase()}`,
    status: o.status,
    notes: o.notes || "",
    reportUrl: o.reportUrl || null,
    reportStoragePath: o.reportStoragePath || null,
    uploadedBy: o.uploadedBy || null,
    orderedAt: o.orderedAt.toISOString(),
    formattedDate: o.orderedAt.toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }),
    completedAt: o.completedAt ? o.completedAt.toISOString() : null,
  }));

  await logAuditNonBlocking("LAB_ORDER_LIST_VIEWED", "LabOrder", undefined, {
    count: result.length,
    filtered: Boolean(filters?.search || (filters?.status && filters.status !== "ALL")),
  });

  return result;
}

export async function updateLabOrderStatus(orderId: string, status: "PENDING" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED") {
  const currentUser = await requirePermission("lab:order_write");
  const existing = await prisma.labOrder.findFirst({
    where: { id: orderId, clinicId: currentUser.clinicId },
    select: { id: true },
  });
  if (!existing) {
    throw new Error("Lab order not found for your clinic.");
  }
  const data: any = { status };
  if (status === "COMPLETED") {
    data.completedAt = new Date();
  }

  const order = await prisma.labOrder.update({
    where: { id: existing.id },
    data,
  });

  await logAudit("LAB_ORDER_STATUS_UPDATED", "LabOrder", order.id, { status });

  revalidatePath("/lab-dashboard");
  revalidatePath("/patients");
  revalidatePath("/prescriptions");
  return order;
}

export async function deletePendingLabOrder(orderId: string) {
  const currentUser = await requirePermission("lab:order_delete");
  if (currentUser.role !== "SUPER_ADMIN") {
    throw new Error("Forbidden: Only Super Admin can delete pending lab orders.");
  }

  const existing = await prisma.labOrder.findFirst({
    where: { id: orderId, clinicId: currentUser.clinicId },
    include: {
      patient: { select: { patientNumber: true } },
      labTest: { select: { name: true } },
    },
  });
  if (!existing) {
    throw new Error("Lab order not found for your clinic.");
  }
  if (existing.status !== "PENDING") {
    throw new Error("Only pending lab orders can be deleted.");
  }

  await prisma.labOrder.delete({
    where: { id: existing.id },
  });

  await logAudit("LAB_ORDER_DELETED", "LabOrder", existing.id, {
    testName: existing.labTest?.name,
    patientId: existing.patientId,
    status: existing.status,
  });

  revalidatePath("/lab-dashboard");
  revalidatePath("/patients");
  revalidatePath(`/patients/${existing.patient.patientNumber}`);
  revalidatePath("/prescriptions");
  revalidatePath("/");
  return { success: true };
}

export async function uploadLabReport(formData: FormData) {
  const currentUser = await requirePermission("lab:order_write");
  const file = formData.get("file") as File;
  const orderId = formData.get("orderId") as string;
  const notes = (formData.get("notes") as string) || "";
  const uploadedBy = (formData.get("uploadedBy") as string) || `${currentUser.firstName} ${currentUser.lastName}`;

  if (!orderId) {
    return { success: false, error: "No Lab Order ID provided" };
  }

  const order = await prisma.labOrder.findFirst({
    where: {
      id: orderId,
      clinicId: currentUser.clinicId,
      patient: { clinicId: currentUser.clinicId, isArchived: false },
    },
    include: { patient: true, labTest: true },
  });

  if (!order) {
    return { success: false, error: "Lab Order not found" };
  }

  if (!file || file.size === 0) {
    // If completing without a file upload
    await prisma.labOrder.update({
      where: { id: orderId },
      data: {
        status: "COMPLETED",
        notes: notes ? `${order.notes ? order.notes + " | " : ""}${notes}` : order.notes,
        uploadedBy,
        completedAt: new Date(),
      },
    });

    revalidatePath("/lab-dashboard");
    revalidatePath("/patients");
    return { success: true, message: "Status updated to Completed" };
  }

  let validated;
  try {
    validated = await validateUploadedFile(file, { kind: "report" });
  } catch (err: any) {
    return { success: false, error: err?.message || "Invalid report file." };
  }

  const { buffer, mimeType, canonicalExt, safeDisplayName, sizeBytes } = validated;

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const isDemoMode =
    !supabaseUrl ||
    !supabaseAnonKey ||
    supabaseUrl.includes("your-project") ||
    supabaseAnonKey.includes("your-anon-key");

  const storagePath = buildLabReportStorageKey(order.patientId, canonicalExt);
  let reportUrl: string | null = null;

  if (!isDemoMode) {
    const supabase = await createAdminClient();
    const { error: uploadError } = await supabase.storage
      .from("reports")
      .upload(storagePath, buffer, {
        contentType: mimeType,
        upsert: false,
      });

    if (uploadError) {
      return { success: false, error: uploadError.message || "Storage upload failed." };
    }
    // Never store long-lived signed URLs in DB; consumers fetch 300s audited URLs on demand.
  } else {
    reportUrl = `/demo-report-${safeDisplayName}`;
  }

  // Create MedicalReport record
  const medicalReport = await prisma.medicalReport.create({
    data: {
      patientId: order.patientId,
      category: order.labTest.category || "Lab Report",
      title: `${order.labTest.name} Report`,
      storagePath,
      mimeType,
      sizeBytes: BigInt(sizeBytes),
      uploadedBy,
    },
  });

  // Update LabOrder (reportUrl omitted so private bucket always requires server-side 300s URL signing)
  await prisma.labOrder.update({
    where: { id: orderId },
    data: {
      status: "COMPLETED",
      reportUrl,
      reportStoragePath: storagePath,
      uploadedBy,
      notes: notes ? `${order.notes ? order.notes + " | " : ""}${notes}` : order.notes,
      completedAt: new Date(),
    },
  });

  await logAudit("LAB_REPORT_UPLOADED", "LabOrder", order.id, {
    testName: order.labTest.name,
    patientId: order.patientId,
  });

  revalidatePath("/lab-dashboard");
  revalidatePath("/patients");
  revalidatePath("/prescriptions");

  return { success: true, reportUrl };
}

export async function getPatientLabOrders(patientId: string) {
  const currentUser = await requirePermission("lab:order_read");
  const orders = await prisma.labOrder.findMany({
    where: {
      patientId,
      clinicId: currentUser.clinicId,
      patient: { clinicId: currentUser.clinicId, isArchived: false },
    },
    include: {
      doctor: true,
      labTest: true,
    },
    orderBy: { orderedAt: "desc" },
  });

  return orders.map((o) => ({
    id: o.id,
    testName: o.labTest.name,
    category: o.labTest.category,
    price: Number(o.labTest.price),
    doctorName: `Dr. ${o.doctor.firstName} ${o.doctor.lastName}`,
    status: o.status,
    notes: o.notes || "",
    reportUrl: o.reportUrl || null,
    reportStoragePath: o.reportStoragePath || null,
    orderedAt: o.orderedAt.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }),
    completedAt: o.completedAt
      ? o.completedAt.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })
      : null,
  }));
}
