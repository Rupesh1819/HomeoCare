"use server";

import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { logAudit, logAuditNonBlocking } from "@/lib/audit";
import { createNotification } from "./notifications";
import { requirePermission } from "@/lib/permissions";
import { getPrimaryClinic } from "@/lib/clinic";
import { createPatientSchema, updatePatientSchema } from "@/lib/validation";
import { recordPatientConsent } from "@/app/actions/privacy";

export async function getPatients(query?: string, status?: string) {
  await requirePermission("patient:read");
  const where: any = { isArchived: false };

  if (query) {
    where.OR = [
      { firstName: { contains: query, mode: "insensitive" } },
      { lastName: { contains: query, mode: "insensitive" } },
      { patientNumber: { contains: query, mode: "insensitive" } },
      { mobile: { contains: query } },
      { disease: { contains: query, mode: "insensitive" } },
    ];
  }

  const patients = await prisma.patient.findMany({
    where,
    select: {
      id: true,
      patientNumber: true,
      firstName: true,
      lastName: true,
      dateOfBirth: true,
      gender: true,
      mobile: true,
      email: true,
      disease: true,
      chiefComplaint: true,
      allergyHistory: true,
      updatedAt: true,
      followUps: {
        where: { status: { notIn: ["COMPLETED", "CANCELLED"] } },
        orderBy: { dueAt: "asc" },
        take: 1,
        select: { dueAt: true },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 500,
  });

  const now = new Date();
  const mapped = patients.map((p) => {
    const nextFu = p.followUps[0];
    let patientStatus: "Active" | "Follow-up" | "Emergency" = "Active";
    if (nextFu) {
      patientStatus = nextFu.dueAt < now ? "Emergency" : "Follow-up";
    }

    return {
      id: p.patientNumber,
      dbId: p.id,
      name: `${p.firstName} ${p.lastName}`,
      initials: `${p.firstName[0] || ""}${p.lastName[0] || ""}`.toUpperCase(),
      age: p.dateOfBirth
        ? Math.floor(
            (Date.now() - p.dateOfBirth.getTime()) / (365.25 * 86400000)
          )
        : 0,
      gender:
        p.gender === "MALE"
          ? "Male"
          : p.gender === "FEMALE"
            ? "Female"
            : "Other",
      mobile: p.mobile,
      email: p.email || "",
      condition: p.disease || p.chiefComplaint || "",
      chiefComplaint: p.chiefComplaint || "",
      allergyHistory: p.allergyHistory || "",
      lastVisit: p.updatedAt.toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      }),
      nextFollowUp: nextFu
        ? nextFu.dueAt.toLocaleDateString("en-IN", {
            day: "2-digit",
            month: "short",
            year: "numeric",
          })
        : "-",
      status: patientStatus,
      color: ["#dbeafe", "#dcfce7", "#f3e8ff", "#fee2e2", "#fef3c7", "#cffafe"][
        Math.abs(p.firstName.charCodeAt(0) || 0) % 6
      ],
    };
  });

  const result =
    status && status !== "All"
      ? mapped.filter((p) => p.status === status)
      : mapped;

  await logAuditNonBlocking("PATIENT_LIST_VIEWED", "Patient", undefined, {
    count: result.length,
    filtered: Boolean(query || (status && status !== "All")),
  });

  return result;
}

export async function getRecentPatients(limit = 4) {
  await requirePermission("patient:read");
  const patients = await prisma.patient.findMany({
    where: { isArchived: false },
    select: {
      patientNumber: true,
      firstName: true,
      lastName: true,
      disease: true,
      chiefComplaint: true,
      updatedAt: true,
    },
    orderBy: { createdAt: "desc" },
    take: limit,
  });

  return patients.map((p) => ({
    id: p.patientNumber,
    name: `${p.firstName} ${p.lastName}`,
    initials: `${p.firstName[0] || ""}${p.lastName[0] || ""}`.toUpperCase(),
    condition: p.disease || p.chiefComplaint || "",
    lastVisit: p.updatedAt.toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    }),
    color: ["#dbeafe", "#dcfce7", "#f3e8ff", "#fee2e2", "#fef3c7", "#cffafe"][
      Math.abs(p.firstName.charCodeAt(0) || 0) % 6
    ],
  }));
}

export async function getPatientById(patientNumber: string) {
  await requirePermission("patient:read");
  const patient = await prisma.patient.findFirst({
    where: { patientNumber, isArchived: false },
    include: {
      appointments: {
        orderBy: { scheduledAt: "desc" },
        take: 20,
        include: { doctor: { include: { user: true } } },
      },
      treatments: {
        orderBy: { consultationDate: "desc" },
        take: 20,
        include: { doctor: true },
      },
      prescriptions: {
        orderBy: { createdAt: "desc" },
        take: 20,
        include: { items: true, doctor: { include: { doctor: true } } },
      },
      invoices: {
        orderBy: { createdAt: "desc" },
        take: 20,
        include: { payments: true },
      },
      followUps: { orderBy: { dueAt: "asc" }, take: 20 },
      reports: { orderBy: { createdAt: "desc" }, take: 20 },
      vitals: { orderBy: { recordedAt: "desc" }, take: 5 },
      labOrders: {
        orderBy: { orderedAt: "desc" },
        take: 20,
        include: { labTest: true, doctor: true },
      },
    },
  });
  if (patient) {
    await logAudit("PATIENT_RECORD_VIEWED", "Patient", patient.id, {
      patientNumber: patient.patientNumber,
    });
  }
  return patient;
}

export async function createPatient(data: {
  firstName: string;
  lastName: string;
  gender: string;
  mobile: string;
  email?: string;
  dateOfBirth?: string;
  chiefComplaint?: string;
  symptoms?: string;
  disease?: string;
  address?: string;
  city?: string;
  state?: string;
  country?: string;
  allergyHistory?: string;
  familyHistory?: string;
  previousTreatments?: string;
  emergencyName?: string;
  emergencyRelation?: string;
  emergencyMobile?: string;
  vitals?: {
    bp?: string;
    heartRate?: number | null;
    weight?: number | null;
    temperature?: number | null;
  };
  consents?: {
    dataProcessing?: boolean;
    medicalTreatment?: boolean;
    whatsappOptIn?: boolean;
    smsOptIn?: boolean;
    guardianName?: string;
    guardianRelation?: string;
  };
}) {
  const currentUser = await requirePermission("patient:write");

  const parsed = createPatientSchema.safeParse(data);
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message || "Invalid patient details.");
  }
  const input = parsed.data;

  const clinic = await getPrimaryClinic(prisma, currentUser.clinicId);
  if (!clinic) throw new Error("No clinic found. Run seed first.");

  const existingDuplicate = await prisma.patient.findFirst({
    where: {
      clinicId: clinic.id,
      isArchived: false,
      mobile: input.mobile,
      firstName: { equals: input.firstName, mode: "insensitive" },
    },
    select: { patientNumber: true, firstName: true, lastName: true },
  });
  if (existingDuplicate) {
    throw new Error(
      `Duplicate patient detected: ${existingDuplicate.firstName} ${existingDuplicate.lastName} (${existingDuplicate.patientNumber}) already exists with mobile ${input.mobile}.`
    );
  }

  const patient = await prisma.$transaction(async (tx) => {
    const latest = await tx.patient.findFirst({
      where: { clinicId: clinic.id },
      orderBy: { createdAt: "desc" },
      select: { patientNumber: true },
    });
    const lastSeq = latest?.patientNumber
      ? parseInt(latest.patientNumber.split("-").pop() || "0", 10) || 0
      : 0;
    const totalCount = await tx.patient.count({ where: { clinicId: clinic.id } });
    let nextSeq = Math.max(lastSeq, totalCount) + 1;

    for (let attempt = 0; attempt < 5; attempt++) {
      const patientNumber = `PAT-${new Date().getFullYear()}-${String(nextSeq + attempt).padStart(5, "0")}`;
      try {
        const createdPatient = await tx.patient.create({
          data: {
            clinicId: clinic.id,
            patientNumber,
            firstName: input.firstName,
            lastName: input.lastName,
            gender: input.gender,
            mobile: input.mobile,
            email: input.email || undefined,
            dateOfBirth: input.dateOfBirth ? new Date(input.dateOfBirth) : undefined,
            chiefComplaint: input.chiefComplaint || undefined,
            symptoms: input.symptoms || undefined,
            disease: input.disease || undefined,
            address: input.address || undefined,
            city: input.city || undefined,
            state: input.state || undefined,
            country: input.country || "India",
            allergyHistory: input.allergyHistory || undefined,
            familyHistory: input.familyHistory || undefined,
            previousTreatments: input.previousTreatments || undefined,
            emergencyName: input.emergencyName || undefined,
            emergencyRelation: input.emergencyRelation || undefined,
            emergencyMobile: input.emergencyMobile || undefined,
          },
        });

        const hasVitals =
          input.vitals &&
          Boolean(
            input.vitals.bp ||
              input.vitals.heartRate !== undefined && input.vitals.heartRate !== null ||
              input.vitals.weight !== undefined && input.vitals.weight !== null ||
              input.vitals.temperature !== undefined && input.vitals.temperature !== null
          );

        if (hasVitals && input.vitals) {
          await tx.vitals.create({
            data: {
              patientId: createdPatient.id,
              bp: input.vitals.bp || null,
              heartRate: input.vitals.heartRate ?? null,
              weight: input.vitals.weight ?? null,
              temperature: input.vitals.temperature ?? null,
              recordedBy: `${currentUser.firstName} ${currentUser.lastName}`,
            },
          });
        }

        return createdPatient;
      } catch (err: any) {
        if (err?.code === "P2002" && attempt < 4) continue;
        throw err;
      }
    }
    throw new Error("Could not generate unique patient number.");
  });

  await logAudit("PATIENT_REGISTERED", "Patient", patient.id, {
    name: `${patient.firstName} ${patient.lastName}`,
    patientNumber: patient.patientNumber,
  });

  if (data.consents) {
    const consentEntries: {
      consentType:
        | "DATA_PROCESSING"
        | "MEDICAL_TREATMENT"
        | "WHATSAPP_COMMUNICATION"
        | "SMS_COMMUNICATION";
      status: "GRANTED" | "DECLINED";
      legalBasis: "CONSENT" | "MEDICAL_CARE";
    }[] = [
      {
        consentType: "DATA_PROCESSING",
        status: data.consents.dataProcessing ? "GRANTED" : "DECLINED",
        legalBasis: "CONSENT",
      },
      {
        consentType: "MEDICAL_TREATMENT",
        status: data.consents.medicalTreatment ? "GRANTED" : "DECLINED",
        legalBasis: "MEDICAL_CARE",
      },
      {
        consentType: "WHATSAPP_COMMUNICATION",
        status: data.consents.whatsappOptIn ? "GRANTED" : "DECLINED",
        legalBasis: "CONSENT",
      },
      {
        consentType: "SMS_COMMUNICATION",
        status: data.consents.smsOptIn ? "GRANTED" : "DECLINED",
        legalBasis: "CONSENT",
      },
    ];

    for (const c of consentEntries) {
      await recordPatientConsent({
        patientId: patient.id,
        consentType: c.consentType,
        status: c.status,
        legalBasis: c.legalBasis,
        collectionMethod: "REGISTRATION_DRAWER",
        guardianName: data.consents.guardianName,
        guardianRelation: data.consents.guardianRelation,
      }).catch((err) => {
        console.error("Failed persisting registration consent:", err);
      });
    }
  }

  await createNotification(
    "New Patient Registered",
    `${patient.firstName} ${patient.lastName} was registered.`,
    "PATIENT"
  );

  revalidatePath("/patients");
  revalidatePath("/");
  return {
    id: patient.id,
    patientNumber: patient.patientNumber,
    firstName: patient.firstName,
    lastName: patient.lastName,
  };
}

export async function getPatientCount() {
  await requirePermission("patient:read");
  return prisma.patient.count({ where: { isArchived: false } });
}

export async function deletePatient(dbId: string) {
  const currentUser = await requirePermission("patient:archive");
  if (currentUser.role !== "SUPER_ADMIN") {
    throw new Error("Forbidden: Only Super Admin can delete patient records.");
  }

  const existing = await prisma.patient.findFirst({
    where: { id: dbId, clinicId: currentUser.clinicId },
    select: { id: true, firstName: true, lastName: true, patientNumber: true },
  });
  if (!existing) {
    throw new Error("Patient not found.");
  }

  const cleanupSummary = await prisma.$transaction(async (tx) => {
    const patient = await tx.patient.update({
      where: { id: existing.id },
      data: { isArchived: true },
    });

    const deletedLabOrders = await tx.labOrder.deleteMany({
      where: {
        patientId: existing.id,
        status: { in: ["PENDING", "IN_PROGRESS"] },
      },
    });

    const patientPrescriptions = await tx.prescription.findMany({
      where: { patientId: existing.id },
      select: { id: true, prescriptionNo: true },
    });
    const rxNos = patientPrescriptions.map((r) => r.prescriptionNo);
    const dispensedTxs =
      rxNos.length > 0
        ? await tx.stockTransaction.findMany({
            where: {
              type: "DISPENSE",
              reference: { in: rxNos },
            },
            select: { reference: true },
          })
        : [];
    const dispensedSet = new Set(
      dispensedTxs.map((t) => t.reference).filter((r): r is string => Boolean(r))
    );
    const pendingRxIds = patientPrescriptions
      .filter((r) => !dispensedSet.has(r.prescriptionNo))
      .map((r) => r.id);

    const deletedPrescriptions =
      pendingRxIds.length > 0
        ? await tx.prescription.deleteMany({
            where: { id: { in: pendingRxIds } },
          })
        : { count: 0 };

    const cancelledAppointments = await tx.appointment.updateMany({
      where: {
        patientId: existing.id,
        status: { in: ["SCHEDULED", "CONFIRMED", "WAITING"] },
      },
      data: { status: "CANCELLED" },
    });

    const deletedFollowUps = await tx.followUp.deleteMany({
      where: {
        patientId: existing.id,
        status: { in: ["UPCOMING", "DUE", "OVERDUE"] },
      },
    });

    const deletedPendingInvoices = await tx.invoice.deleteMany({
      where: {
        patientId: existing.id,
        status: "PENDING",
        payments: { none: {} },
      },
    });

    return {
      patient,
      deletedLabOrders: deletedLabOrders.count,
      deletedPrescriptions: deletedPrescriptions.count,
      cancelledAppointments: cancelledAppointments.count,
      deletedFollowUps: deletedFollowUps.count,
      deletedPendingInvoices: deletedPendingInvoices.count,
    };
  });

  const { patient, ...counts } = cleanupSummary;

  await logAudit("PATIENT_DELETED", "Patient", patient.id, {
    name: `${patient.firstName} ${patient.lastName}`,
    patientNumber: patient.patientNumber,
    archived: true,
    ...counts,
  });

  revalidatePath("/patients");
  revalidatePath(`/patients/${patient.patientNumber}`);
  revalidatePath("/treatments");
  revalidatePath("/prescriptions");
  revalidatePath("/appointments");
  revalidatePath("/follow-ups");
  revalidatePath("/lab-dashboard");
  revalidatePath("/inventory");
  revalidatePath("/billing");
  revalidatePath("/reports");
  revalidatePath("/");
  return { success: true };
}

export async function updatePatient(
  dbId: string,
  data: Partial<{
    firstName: string;
    lastName: string;
    gender: any;
    mobile: string;
    email: string;
    dateOfBirth: Date;
    address: string;
    city: string;
    state: string;
    country: string;
    chiefComplaint: string;
    disease: string;
    symptoms: string;
    allergyHistory: string;
    familyHistory: string;
    previousTreatments: string;
    emergencyName: string;
    emergencyRelation: string;
    emergencyMobile: string;
  }>
) {
  await requirePermission("patient:write");
  const parsed = updatePatientSchema.safeParse(data);
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message || "Invalid patient update payload.");
  }

  const safeData = parsed.data;
  const patient = await prisma.patient.update({
    where: { id: dbId },
    data: {
      ...(safeData.firstName !== undefined ? { firstName: safeData.firstName } : {}),
      ...(safeData.lastName !== undefined ? { lastName: safeData.lastName } : {}),
      ...(safeData.gender !== undefined ? { gender: safeData.gender } : {}),
      ...(safeData.mobile !== undefined ? { mobile: safeData.mobile } : {}),
      ...(safeData.email !== undefined ? { email: safeData.email || null } : {}),
      ...(safeData.dateOfBirth !== undefined ? { dateOfBirth: safeData.dateOfBirth } : {}),
      ...(safeData.address !== undefined ? { address: safeData.address || null } : {}),
      ...(safeData.city !== undefined ? { city: safeData.city || null } : {}),
      ...(safeData.state !== undefined ? { state: safeData.state || null } : {}),
      ...(safeData.country !== undefined ? { country: safeData.country } : {}),
      ...(safeData.chiefComplaint !== undefined ? { chiefComplaint: safeData.chiefComplaint || null } : {}),
      ...(safeData.disease !== undefined ? { disease: safeData.disease || null } : {}),
      ...(safeData.symptoms !== undefined ? { symptoms: safeData.symptoms || null } : {}),
      ...(safeData.allergyHistory !== undefined ? { allergyHistory: safeData.allergyHistory || null } : {}),
      ...(safeData.familyHistory !== undefined ? { familyHistory: safeData.familyHistory || null } : {}),
      ...(safeData.previousTreatments !== undefined ? { previousTreatments: safeData.previousTreatments || null } : {}),
      ...(safeData.emergencyName !== undefined ? { emergencyName: safeData.emergencyName || null } : {}),
      ...(safeData.emergencyRelation !== undefined ? { emergencyRelation: safeData.emergencyRelation || null } : {}),
      ...(safeData.emergencyMobile !== undefined ? { emergencyMobile: safeData.emergencyMobile || null } : {}),
    },
  });

  await logAudit("PATIENT_UPDATED", "Patient", patient.id, {
    name: `${patient.firstName} ${patient.lastName}`,
    patientNumber: patient.patientNumber,
  });

  revalidatePath("/patients");
  revalidatePath(`/patients/${patient.patientNumber}`);
  return {
    id: patient.id,
    patientNumber: patient.patientNumber,
  };
}

export async function addTreatment(
  patientId: string,
  data: {
    symptoms: string;
    observations?: string;
    diagnosis: string;
    medicines?: { medicine: string; potency: string; dosage: string; duration?: string }[];
    medicine?: string;
    potency?: string;
    dosage?: string;
    duration?: string;
    doctorNotes?: string;
  }
) {
  const profile = await requirePermission("clinical:write");

  const medsList = (
    data.medicines && data.medicines.length > 0
      ? data.medicines
      : [
          {
            medicine: data.medicine || "",
            potency: data.potency || "30 CH",
            dosage: data.dosage || "",
            duration: data.duration || "",
          },
        ]
  )
    .map((m) => ({
      medicine: m.medicine.trim(),
      potency: m.potency.trim() || "30 CH",
      dosage: m.dosage.trim(),
      duration: (m.duration || "").trim(),
    }))
    .filter((m) => m.medicine.length > 0);

  if (medsList.length === 0) {
    throw new Error("Please add at least one medicine.");
  }

  const summaryMedicine =
    medsList.length === 1
      ? medsList[0].medicine
      : medsList.map((m) => `${m.medicine} (${m.potency})`).join(", ");
  const summaryPotency =
    medsList.length === 1 ? medsList[0].potency : `${medsList.length} remedies`;
  const summaryDosage =
    medsList.length === 1
      ? medsList[0].dosage
      : medsList.map((m) => m.dosage || "-").join(" | ");
  const summaryDuration =
    medsList.length === 1
      ? medsList[0].duration || undefined
      : medsList.map((m) => m.duration).filter(Boolean).join(", ") || undefined;

  const treatment = await prisma.$transaction(async (tx) => {
    const created = await tx.treatment.create({
      data: {
        patientId,
        doctorUserId: profile.id,
        consultationDate: new Date(),
        symptoms: data.symptoms,
        observations: data.observations,
        diagnosis: data.diagnosis,
        medicine: summaryMedicine,
        potency: summaryPotency,
        dosage: summaryDosage,
        duration: summaryDuration,
        doctorNotes: data.doctorNotes,
      },
    });

    const rxCount = await tx.prescription.count();
    const prescriptionNo = `RX-${new Date().getFullYear()}-${String(rxCount + 1).padStart(5, "0")}`;

    await tx.prescription.create({
      data: {
        patientId,
        doctorUserId: profile.id,
        treatmentId: created.id,
        prescriptionNo,
        instructions: data.doctorNotes || undefined,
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

    return created;
  });

  await logAudit("TREATMENT_ADDED", "Treatment", treatment.id, {
    patientId,
    diagnosis: data.diagnosis,
    medicinesCount: medsList.length,
  });

  const patient = await prisma.patient.findUnique({ where: { id: patientId } });
  if (patient) {
    revalidatePath(`/patients/${patient.patientNumber}`);
  }
  revalidatePath("/treatments");
  revalidatePath("/prescriptions");
  revalidatePath("/inventory");

  return { success: true, treatmentId: treatment.id };
}
