"use server";

import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/permissions";
import { logAudit } from "@/lib/audit";
import { createNotification } from "./notifications";
import { getPrimaryClinic } from "@/lib/clinic";

export type TreatmentMedicineInput = {
  medicine: string;
  potency: string;
  dosage?: string;
  duration?: string;
};

export type TreatmentLabTestInput = {
  labTestId: string;
  notes?: string;
};

export async function getDefaultConsultationFee(): Promise<number> {
  const currentUser = await requirePermission("billing:read");
  const doctor =
    (currentUser.role === "DOCTOR"
      ? await prisma.doctor.findUnique({ where: { userId: currentUser.id } })
      : null) || (await prisma.doctor.findFirst());

  return doctor ? Number(doctor.consultationFee || 500) : 500;
}

export async function getTreatments() {
  const currentUser = await requirePermission("clinical:read");
  const treatments = await prisma.treatment.findMany({
    where: {
      patient: {
        clinicId: currentUser.clinicId,
        isArchived: false,
      },
    },
    include: {
      patient: true,
      doctor: true,
      prescription: {
        include: { items: true },
      },
    },
    orderBy: { consultationDate: "desc" },
    take: 50,
  });

  return treatments.map((t) => {
    const rxItems = t.prescription?.items || [];
    const medicineSummary =
      rxItems.length > 0
        ? rxItems.map((i) => `${i.medicine} (${i.potency})`).join(", ")
        : `${t.medicine} ${t.potency}`;

    return {
      id: t.id,
      date: t.consultationDate.toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      }),
      patient: `${t.patient.firstName} ${t.patient.lastName}`,
      patientNumber: t.patient.patientNumber,
      diagnosis: t.diagnosis,
      medicine: medicineSummary,
      followup: t.followUpDate
        ? t.followUpDate.toLocaleDateString("en-IN", {
            day: "2-digit",
            month: "short",
          })
        : "-",
    };
  });
}

export async function createTreatment(data: {
  patientId?: string;
  patientName?: string;
  appointmentId?: string;
  consultationDate?: string;
  symptoms: string;
  observations?: string;
  diagnosis: string;
  medicines?: TreatmentMedicineInput[];
  labTests?: TreatmentLabTestInput[];
  medicine?: string;
  potency?: string;
  dosage?: string;
  duration?: string;
  doctorNotes?: string;
  followUpDate?: string;
  generateInvoice?: boolean;
  consultationFee?: number;
  medicineCharges?: number;
  discount?: number;
}) {
  const currentUser = await requirePermission("clinical:write");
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
  const doctorUserId = doctorUser?.id || currentUser.id;

  let patient = data.patientId
    ? await prisma.patient.findUnique({ where: { id: data.patientId } })
    : null;

  if (!patient && data.patientName) {
    const nameParts = data.patientName.trim().split(" ");
    const firstName = nameParts[0];
    const lastName = nameParts.slice(1).join(" ") || "";

    patient = await prisma.patient.findFirst({
      where: {
        clinicId: clinic.id,
        firstName: { equals: firstName, mode: "insensitive" },
        ...(lastName ? { lastName: { equals: lastName, mode: "insensitive" } } : {}),
      },
    });
  }

  if (!patient) throw new Error("Patient not found.");

  const medsList: TreatmentMedicineInput[] = (
    data.medicines && data.medicines.length > 0
      ? data.medicines
      : [
          {
            medicine: data.medicine || "",
            potency: data.potency || "30C",
            dosage: data.dosage || "",
            duration: data.duration || "",
          },
        ]
  )
    .map((m) => ({
      medicine: m.medicine.trim(),
      potency: m.potency.trim() || "30C",
      dosage: (m.dosage || "").trim(),
      duration: (m.duration || "").trim(),
    }))
    .filter((m) => m.medicine.length > 0);

  if (medsList.length === 0) {
    throw new Error("Please add at least one medicine.");
  }

  const followUpDt = data.followUpDate ? new Date(data.followUpDate) : undefined;
  const consultDt = data.consultationDate ? new Date(data.consultationDate) : new Date();

  const summaryMedicine =
    medsList.length === 1
      ? medsList[0].medicine
      : medsList.map((m) => `${m.medicine} (${m.potency})`).join(", ");
  const summaryPotency =
    medsList.length === 1 ? medsList[0].potency : `${medsList.length} remedies`;
  const summaryDosage =
    medsList.length === 1
      ? medsList[0].dosage || ""
      : medsList.map((m) => m.dosage || "-").join(" | ");
  const summaryDuration =
    medsList.length === 1
      ? medsList[0].duration || undefined
      : medsList
          .map((m) => m.duration)
          .filter(Boolean)
          .join(", ") || undefined;

  const shouldGenerateInvoice = data.generateInvoice !== false;
  const consultationFee = Math.max(
    0,
    data.consultationFee ?? Number(doctorUser?.doctor?.consultationFee || 500)
  );
  const medicineCharges = Math.max(0, data.medicineCharges ?? 0);
  const discount = Math.max(0, data.discount ?? 0);

  const result = await prisma.$transaction(async (tx) => {
    let validAppointmentId: string | undefined;
    if (data.appointmentId) {
      const existingAppt = await tx.appointment.findUnique({
        where: { id: data.appointmentId },
        include: { treatment: true },
      });
      if (existingAppt && !existingAppt.treatment) {
        validAppointmentId = existingAppt.id;
      }
      if (existingAppt) {
        await tx.appointment.update({
          where: { id: existingAppt.id },
          data: { status: "COMPLETED" },
        });
      }
    }

    const createdTreatment = await tx.treatment.create({
      data: {
        patientId: patient!.id,
        doctorUserId,
        appointmentId: validAppointmentId,
        consultationDate: consultDt,
        symptoms: data.symptoms,
        observations: data.observations || undefined,
        diagnosis: data.diagnosis,
        medicine: summaryMedicine,
        potency: summaryPotency,
        dosage: summaryDosage,
        duration: summaryDuration,
        doctorNotes: data.doctorNotes,
        followUpDate: followUpDt,
      },
    });

    const rxCount = await tx.prescription.count();
    const prescriptionNo = `RX-${new Date().getFullYear()}-${String(rxCount + 1).padStart(5, "0")}`;

    const createdRx = await tx.prescription.create({
      data: {
        patientId: patient!.id,
        doctorUserId,
        treatmentId: createdTreatment.id,
        prescriptionNo,
        instructions: data.doctorNotes || undefined,
        followUpDate: followUpDt,
        items: {
          create: medsList.map((m) => ({
            medicine: m.medicine,
            potency: m.potency,
            dosage: m.dosage || "-",
            duration: m.duration || undefined,
          })),
        },
      },
    });

    const orderedTests: { name: string; category: string; notes: string }[] = [];
    let totalLabCharges = 0;
    if (data.labTests && data.labTests.length > 0) {
      const labTestDetails = await tx.labTest.findMany({
        where: { id: { in: data.labTests.map((t) => t.labTestId) } },
      });

      for (const req of data.labTests) {
        const detail = labTestDetails.find((d) => d.id === req.labTestId);
        if (detail) {
          totalLabCharges += Number(detail.price);
          orderedTests.push({
            name: detail.name,
            category: detail.category,
            notes: req.notes || "",
          });
          await tx.labOrder.create({
            data: {
              clinicId: clinic.id,
              patientId: patient!.id,
              appointmentId: validAppointmentId,
              prescriptionId: createdRx.id,
              doctorId: doctorUserId,
              labTestId: detail.id,
              status: "PENDING",
              notes: req.notes || null,
            },
          });
        }
      }
    }

    let invoiceNumber: string | null = null;
    const invoiceTotal = Math.max(
      0,
      consultationFee + medicineCharges + totalLabCharges - discount
    );

    if (shouldGenerateInvoice && invoiceTotal > 0) {
      const branch = clinic.branches[0];
      if (branch) {
        const invCount = await tx.invoice.count();
        invoiceNumber = `INV-${new Date().getFullYear()}-${String(invCount + 1).padStart(4, "0")}`;
        await tx.invoice.create({
          data: {
            clinicId: clinic.id,
            branchId: branch.id,
            patientId: patient!.id,
            invoiceNumber,
            consultationFee,
            medicineCharges,
            labCharges: totalLabCharges,
            discount,
            total: invoiceTotal,
            status: "PENDING",
          },
        });
      }
    }

    if (followUpDt) {
      const todayStart = new Date();
      todayStart.setHours(0, 0, 0, 0);
      const todayEnd = new Date(todayStart);
      todayEnd.setHours(23, 59, 59, 999);
      const status =
        followUpDt < todayStart
          ? "OVERDUE"
          : followUpDt <= todayEnd
            ? "DUE"
            : "UPCOMING";

      await tx.followUp.create({
        data: {
          patientId: patient!.id,
          dueAt: followUpDt,
          status,
          notes: `Follow-up (${prescriptionNo}): ${data.diagnosis}`,
        },
      });
    }

    return {
      createdTreatment,
      prescriptionNo,
      invoiceNumber,
      invoiceTotal,
      orderedTests,
    };
  });

  if (result.orderedTests.length > 0) {
    await createNotification(
      "New Lab Order",
      `${patient.firstName} ${patient.lastName}: ${result.orderedTests.map((t) => t.name).join(", ")}`,
      "LAB"
    );
  }

  await logAudit("TREATMENT_ADDED", "Treatment", result.createdTreatment.id, {
    patientId: patient.id,
    diagnosis: data.diagnosis,
    prescriptionNo: result.prescriptionNo,
    invoiceNumber: result.invoiceNumber,
    medicinesCount: medsList.length,
    labTestsCount: result.orderedTests.length,
  });

  revalidatePath("/treatments");
  revalidatePath("/prescriptions");
  revalidatePath("/appointments");
  revalidatePath("/lab-dashboard");
  revalidatePath("/billing");
  revalidatePath("/inventory");
  revalidatePath("/follow-ups");
  revalidatePath(`/patients/${patient.patientNumber}`);
  revalidatePath("/");

  const patientAge = patient.dateOfBirth
    ? Math.floor((Date.now() - patient.dateOfBirth.getTime()) / (365.25 * 86400000))
    : 0;

  return {
    id: result.createdTreatment.id,
    prescriptionNo: result.prescriptionNo,
    invoiceNumber: result.invoiceNumber,
    invoiceTotal: result.invoiceTotal,
    clinicName: clinic.name,
    branchName: clinic.branches[0]?.name || "Main Clinic",
    clinicPhone: clinic.phone || "",
    clinicAddress: clinic.branches[0]?.address || "",
    clinicRegNo: clinic.registrationNumber || "",
    logoUrl: clinic.logoUrl || "/logo.png",
    doctorName: doctorUser
      ? `Dr. ${doctorUser.firstName} ${doctorUser.lastName}`
      : "Doctor (PENDING CLINIC INPUT)",
    doctorQualification: doctorUser?.doctor?.qualification || "",
    doctorReg: doctorUser?.doctor?.registrationNo || "",
    patientName: `${patient.firstName} ${patient.lastName}`,
    patientNumber: patient.patientNumber,
    patientAge,
    patientGender:
      patient.gender === "MALE"
        ? "Male"
        : patient.gender === "FEMALE"
          ? "Female"
          : "Other",
    date: consultDt.toLocaleDateString("en-IN", {
      day: "numeric",
      month: "long",
      year: "numeric",
    }),
    diagnosis: data.diagnosis,
    items: medsList.map((m) => ({
      medicine: m.medicine,
      potency: m.potency,
      dosage: m.dosage || "-",
    })),
    labTests: result.orderedTests,
    instructions: data.doctorNotes || "",
    followUpDate: followUpDt
      ? followUpDt.toLocaleDateString("en-IN", {
          day: "numeric",
          month: "long",
          year: "numeric",
        })
      : "",
  };
}

export async function getActiveTreatmentCount() {
  const currentUser = await requirePermission("dashboard:view");
  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
  return prisma.treatment.count({
    where: {
      consultationDate: { gte: thirtyDaysAgo },
      patient: { clinicId: currentUser.clinicId, isArchived: false },
    },
  });
}
