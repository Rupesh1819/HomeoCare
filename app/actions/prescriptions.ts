"use server";

import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/permissions";
import { getPrimaryBranch, getPrimaryClinic } from "@/lib/clinic";
import { logAudit } from "@/lib/audit";
import { createNotification } from "./notifications";

export async function getPrescriptions() {
  const currentUser = await requirePermission("prescription:read");
  const prescriptions = await prisma.prescription.findMany({
    where: {
      patient: {
        clinicId: currentUser.clinicId,
        isArchived: false,
      },
    },
    include: {
      patient: true,
      doctor: { include: { doctor: true } },
      items: true,
      treatment: true,
      labOrders: {
        include: {
          labTest: true,
        },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 50,
  });

  const result = prescriptions.map((rx) => ({
    id: rx.id,
    prescriptionNo: rx.prescriptionNo,
    date: rx.createdAt.toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    }),
    patientId: rx.patientId,
    patientNumber: rx.patient.patientNumber,
    patientName: `${rx.patient.firstName} ${rx.patient.lastName}`,
    patientAge: rx.patient.dateOfBirth
      ? Math.floor((Date.now() - rx.patient.dateOfBirth.getTime()) / (365.25 * 86400000))
      : 0,
    patientGender:
      rx.patient.gender === "MALE"
        ? "Male"
        : rx.patient.gender === "FEMALE"
          ? "Female"
          : "Other",
    doctorName: `Dr. ${rx.doctor.firstName} ${rx.doctor.lastName}`,
    doctorQualification: rx.doctor.doctor?.qualification || "",
    doctorRegNo: rx.doctor.doctor?.registrationNo || "",
    diagnosis: rx.treatment?.diagnosis || rx.patient.disease || "Consultation",
    instructions: rx.instructions || "",
    followUpDate: rx.followUpDate
      ? rx.followUpDate.toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      })
      : "",
    items: rx.items.map((item) => ({
      medicine: item.medicine,
      potency: item.potency,
      dosage: item.dosage,
    })),
    labTests: rx.labOrders.map((lo) => ({
      id: lo.id,
      name: lo.labTest.name,
      status: lo.status,
    })),
  }));

  await logAudit("PRESCRIPTION_LIST_VIEWED", "Prescription", undefined, {
    count: result.length,
  });

  return result;
}

export async function createPrescription(data: {
  patientId: string;
  diagnosis: string;
  symptoms?: string;
  items: {
    medicine: string;
    potency: string;
    dosage: string;
    duration?: string;
    instructions?: string;
  }[];
  labTests?: { labTestId: string; notes?: string }[];
  instructions?: string;
  followUpDate?: string;
  generateInvoice?: boolean;
  consultationFee?: number;
  medicineCharges?: number;
  discount?: number;
}) {
  const currentUser = await requirePermission("prescription:write");

  const clinic = await getPrimaryClinic(prisma, currentUser.clinicId);
  if (!clinic) throw new Error("No clinic found.");

  let doctorUser =
    currentUser.role === "DOCTOR"
      ? await prisma.user.findUnique({
        where: { id: currentUser.id },
        include: { doctor: true },
      })
      : null;

  if (!doctorUser) {
    doctorUser = await prisma.user.findFirst({
      where: { role: "DOCTOR" },
      include: { doctor: true },
    });
  }
  if (!doctorUser) throw new Error("No doctor found.");

  const patient = await prisma.patient.findUnique({
    where: { id: data.patientId },
  });

  if (!patient) throw new Error("Patient not found.");

  const followUpDt = data.followUpDate ? new Date(data.followUpDate) : undefined;

  // Create linked Treatment entry when medicines or diagnosis are recorded
  const primaryItem = data.items[0];
  const treatment = await prisma.treatment.create({
    data: {
      patientId: patient.id,
      doctorUserId: doctorUser.id,
      consultationDate: new Date(),
      symptoms: data.symptoms?.trim() || patient.chiefComplaint || data.diagnosis || "Consultation",
      diagnosis: data.diagnosis || "General Consultation",
      medicine: primaryItem?.medicine || "Diagnostic Evaluation",
      potency: primaryItem?.potency || "-",
      dosage: primaryItem?.dosage || "-",
      duration: primaryItem?.duration,
      doctorNotes: data.instructions,
      followUpDate: followUpDt,
    },
  });

  const count = await prisma.prescription.count();
  const prescriptionNo = `RX-${new Date().getFullYear()}-${String(count + 1).padStart(5, "0")}`;

  const prescription = await prisma.prescription.create({
    data: {
      patientId: patient.id,
      doctorUserId: doctorUser.id,
      treatmentId: treatment.id,
      prescriptionNo,
      instructions: data.instructions,
      followUpDate: followUpDt,
      items: {
        create: data.items.map((item) => ({
          medicine: item.medicine,
          potency: item.potency,
          dosage: item.dosage,
          duration: item.duration,
          instructions: item.instructions,
        })),
      },
    },
  });

  if (followUpDt) {
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const todayEnd = new Date(todayStart);
    todayEnd.setHours(23, 59, 59, 999);
    const fuStatus =
      followUpDt < todayStart
        ? "OVERDUE"
        : followUpDt <= todayEnd
          ? "DUE"
          : "UPCOMING";

    await prisma.followUp.create({
      data: {
        patientId: patient.id,
        dueAt: followUpDt,
        status: fuStatus,
        notes: `Follow-up (${prescriptionNo}): ${data.diagnosis}`,
      },
    });
  }

  let totalLabCharges = 0;
  const orderedTestNames: string[] = [];
  if (data.labTests && data.labTests.length > 0) {
    const labTestDetails = await prisma.labTest.findMany({
      where: {
        id: { in: data.labTests.map((t) => t.labTestId) },
      },
    });

    for (const testReq of data.labTests) {
      const detail = labTestDetails.find((d) => d.id === testReq.labTestId);
      if (detail) {
        totalLabCharges += Number(detail.price);
        orderedTestNames.push(detail.name);
        await prisma.labOrder.create({
          data: {
            clinicId: clinic.id,
            patientId: patient.id,
            prescriptionId: prescription.id,
            doctorId: doctorUser.id,
            labTestId: detail.id,
            status: "PENDING",
            notes: testReq.notes || null,
          },
        });
      }
    }
  }

  if (orderedTestNames.length > 0) {
    await createNotification(
      "New Lab Order",
      `${patient.firstName} ${patient.lastName}: ${orderedTestNames.join(", ")}`,
      "LAB"
    );
  }

  const shouldGenerateInvoice = data.generateInvoice !== false;
  const branch = await getPrimaryBranch(clinic.id);
  if (shouldGenerateInvoice && branch) {
    const consultationFee = Math.max(
      0,
      Number(data.consultationFee ?? doctorUser.doctor?.consultationFee ?? 500)
    );
    const medicineCharges = Math.max(
      0,
      Number(data.medicineCharges ?? data.items.length * 100)
    );
    const discount = Math.max(0, Number(data.discount ?? 0));
    const total = Math.max(0, consultationFee + medicineCharges + totalLabCharges - discount);

    if (total > 0) {
      const invCount = await prisma.invoice.count();
      const invoiceNumber = `INV-${new Date().getFullYear()}-${String(invCount + 1).padStart(4, "0")}`;

      await prisma.invoice.create({
        data: {
          clinicId: clinic.id,
          branchId: branch.id,
          patientId: patient.id,
          invoiceNumber,
          consultationFee,
          medicineCharges,
          labCharges: totalLabCharges,
          discount,
          total,
          status: "PENDING",
        },
      });
    }
  }

  await logAudit("PRESCRIPTION_CREATED", "Prescription", prescription.id, {
    prescriptionNo,
    patientId: patient.id,
    itemCount: data.items.length,
    labTestCount: data.labTests?.length || 0,
  });

  revalidatePath("/prescriptions");
  revalidatePath("/lab-dashboard");
  revalidatePath("/billing");
  revalidatePath("/follow-ups");
  revalidatePath("/treatments");
  revalidatePath(`/patients/${patient.patientNumber}`);
  revalidatePath("/");

  return { id: prescription.id, prescriptionNo: prescription.prescriptionNo };
}

export async function deletePrescription(prescriptionDbId: string) {
  const currentUser = await requirePermission("prescription:delete");
  const cleanId = (prescriptionDbId || "").trim();
  if (!cleanId) {
    throw new Error("Invalid prescription ID.");
  }

  const existing = await prisma.prescription.findFirst({
    where: {
      id: cleanId,
      patient: { clinicId: currentUser.clinicId },
    },
    include: {
      patient: { select: { id: true, patientNumber: true } },
      items: { select: { id: true } },
      labOrders: { select: { id: true, status: true } },
    },
  });

  if (!existing) {
    throw new Error("Prescription not found.");
  }

  const activeLabOrder = existing.labOrders.find(
    (lo) => lo.status === "COMPLETED" || lo.status === "IN_PROGRESS"
  );
  if (activeLabOrder) {
    throw new Error(
      "Cannot delete a prescription with in-progress or completed lab orders."
    );
  }

  await prisma.$transaction(async (tx) => {
    if (existing.labOrders.length > 0) {
      await tx.labOrder.updateMany({
        where: { prescriptionId: existing.id },
        data: { prescriptionId: null },
      });
    }
    await tx.prescriptionItem.deleteMany({
      where: { prescriptionId: existing.id },
    });
    await tx.prescription.delete({
      where: { id: existing.id },
    });
  });

  await logAudit("PRESCRIPTION_DELETED", "Prescription", existing.id, {
    prescriptionNo: existing.prescriptionNo,
    patientId: existing.patient.id,
    itemCount: existing.items.length,
    unlinkedPendingLabOrders: existing.labOrders.length,
  });

  revalidatePath("/prescriptions");
  revalidatePath("/lab-dashboard");
  revalidatePath("/treatments");
  revalidatePath(`/patients/${existing.patient.patientNumber}`);
  revalidatePath("/");
}
