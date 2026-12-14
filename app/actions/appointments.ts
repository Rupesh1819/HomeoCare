"use server";

import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { createNotification } from "./notifications";
import { requirePermission } from "@/lib/permissions";
import { logAudit, logAuditNonBlocking } from "@/lib/audit";
import { getPrimaryBranch, getPrimaryClinic } from "@/lib/clinic";
import { isVideoConsultationEnabled } from "@/lib/feature-flags";
import type { Prisma, PrismaClient } from "@prisma/client";

export type AppointmentViewMode = "day" | "week" | "month";

export type GetAppointmentsOptions = {
  dateIso?: string;
  view?: AppointmentViewMode;
  doctorId?: string;
};

function parseDateTime(dateStr: string | undefined, timeStr: string): Date {
  const scheduledDate = dateStr ? new Date(`${dateStr}T00:00:00`) : new Date();
  if (isNaN(scheduledDate.getTime())) {
    throw new Error("Invalid appointment date.");
  }
  const [timePart, meridiem] = timeStr.trim().split(" ");
  const [hours, minutes] = timePart.split(":").map(Number);
  let hour24 = hours;
  if (meridiem?.toUpperCase() === "PM" && hours !== 12) hour24 += 12;
  if (meridiem?.toUpperCase() === "AM" && hours === 12) hour24 = 0;
  scheduledDate.setHours(hour24 || 0, minutes || 0, 0, 0);
  return scheduledDate;
}

function mapPrismaStatusLabel(status: string): string {
  switch (status) {
    case "SCHEDULED":
      return "Scheduled";
    case "CONFIRMED":
      return "Confirmed";
    case "WAITING":
      return "Waiting";
    case "COMPLETED":
      return "Completed";
    case "CANCELLED":
      return "Cancelled";
    case "NO_SHOW":
      return "No Show";
    default:
      return "Confirmed";
  }
}

export async function getDoctorsForScheduling() {
  await requirePermission("appointment:read");
  const doctors = await prisma.doctor.findMany({
    where: { user: { isActive: true } },
    include: { user: true, branch: true },
    orderBy: { user: { firstName: "asc" } },
  });

  return doctors.map((d) => ({
    id: d.id,
    name: `Dr. ${d.user.firstName} ${d.user.lastName}`,
    specialization: d.specialization || "General Practitioner",
    branchName: d.branch.name,
    consultationFee: Number(d.consultationFee),
  }));
}

export async function getAppointmentInsights() {
  const currentUser = await requirePermission("appointment:read");
  const baseWhere = {
    branch: { clinicId: currentUser.clinicId },
    patient: { isArchived: false },
  };
  const [completed, cancelled, noShow, scheduledOrConfirmed, waiting] =
    await Promise.all([
      prisma.appointment.count({ where: { ...baseWhere, status: "COMPLETED" } }),
      prisma.appointment.count({ where: { ...baseWhere, status: "CANCELLED" } }),
      prisma.appointment.count({ where: { ...baseWhere, status: "NO_SHOW" } }),
      prisma.appointment.count({
        where: { ...baseWhere, status: { in: ["SCHEDULED", "CONFIRMED"] } },
      }),
      prisma.appointment.count({ where: { ...baseWhere, status: "WAITING" } }),
    ]);

  const concluded = completed + cancelled + noShow;
  const attendanceRate =
    concluded > 0 ? Math.round((completed / concluded) * 100) : 100;

  return {
    attendanceRate,
    completed,
    cancelled,
    noShow,
    waiting,
    upcomingCount: scheduledOrConfirmed,
  };
}

export async function getAppointments(
  input?: Date | GetAppointmentsOptions
) {
  const currentUser = await requirePermission("appointment:read");

  let baseDate = new Date();
  let view: AppointmentViewMode = "day";
  let doctorId: string | undefined;

  if (input instanceof Date) {
    baseDate = input;
  } else if (input) {
    if (input.dateIso) {
      const parsed = new Date(`${input.dateIso}T00:00:00`);
      if (!isNaN(parsed.getTime())) baseDate = parsed;
    }
    if (input.view) view = input.view;
    if (input.doctorId && input.doctorId !== "ALL") doctorId = input.doctorId;
  }

  let rangeStart = new Date(baseDate);
  let rangeEnd = new Date(baseDate);

  if (view === "day") {
    rangeStart.setHours(0, 0, 0, 0);
    rangeEnd.setHours(23, 59, 59, 999);
  } else if (view === "week") {
    const dayOfWeek = baseDate.getDay();
    rangeStart = new Date(baseDate);
    rangeStart.setDate(baseDate.getDate() - dayOfWeek);
    rangeStart.setHours(0, 0, 0, 0);
    rangeEnd = new Date(rangeStart);
    rangeEnd.setDate(rangeStart.getDate() + 6);
    rangeEnd.setHours(23, 59, 59, 999);
  } else {
    rangeStart = new Date(baseDate.getFullYear(), baseDate.getMonth(), 1, 0, 0, 0);
    rangeEnd = new Date(
      baseDate.getFullYear(),
      baseDate.getMonth() + 1,
      0,
      23,
      59,
      59,
      999
    );
  }

  const appointments = await prisma.appointment.findMany({
    where: {
      scheduledAt: { gte: rangeStart, lte: rangeEnd },
      branch: { clinicId: currentUser.clinicId },
      patient: { isArchived: false },
      ...(doctorId ? { doctorId } : {}),
    },
    select: {
      id: true,
      appointmentNumber: true,
      patientId: true,
      doctorId: true,
      scheduledAt: true,
      durationMin: true,
      mode: true,
      status: true,
      reason: true,
      notes: true,
      patient: {
        select: {
          patientNumber: true,
          firstName: true,
          lastName: true,
          mobile: true,
        },
      },
      doctor: {
        select: {
          user: {
            select: {
              firstName: true,
              lastName: true,
            },
          },
        },
      },
    },
    orderBy: { scheduledAt: "asc" },
  });

  let queueToken = 0;
  const result = appointments.map((a) => {
    const isActiveForToken = a.status !== "CANCELLED" && a.status !== "NO_SHOW";
    if (isActiveForToken) queueToken += 1;

    return {
      id: a.appointmentNumber,
      dbId: a.id,
      tokenNumber: isActiveForToken ? queueToken : null,
      patientId: a.patientId,
      patientNumber: a.patient.patientNumber,
      patient: `${a.patient.firstName} ${a.patient.lastName}`,
      patientMobile: a.patient.mobile,
      doctorId: a.doctorId,
      doctor: `Dr. ${a.doctor.user.firstName} ${a.doctor.user.lastName}`,
      dateIso: a.scheduledAt.toISOString().split("T")[0],
      dateLabel: a.scheduledAt.toLocaleDateString("en-IN", {
        weekday: "short",
        day: "2-digit",
        month: "short",
      }),
      time: a.scheduledAt
        .toLocaleTimeString("en-IN", {
          hour: "2-digit",
          minute: "2-digit",
          hour12: true,
        })
        .toUpperCase(),
      durationMin: a.durationMin,
      mode: a.mode === "VIDEO" ? "Video" : "Clinic",
      status: mapPrismaStatusLabel(a.status),
      rawStatus: a.status,
      reason: a.reason || "",
      notes: a.notes || "",
    };
  });

  await logAuditNonBlocking("APPOINTMENT_LIST_VIEWED", "Appointment", undefined, {
    count: result.length,
    view,
    filteredByDoctor: Boolean(doctorId),
  });

  return result;
}

async function assertNoSlotConflict(
  db: PrismaClient | Prisma.TransactionClient,
  doctorId: string,
  scheduledStart: Date,
  durationMin: number,
  excludeAppointmentId?: string
) {
  const windowStart = new Date(scheduledStart.getTime() - 120 * 60000);
  const windowEnd = new Date(scheduledStart.getTime() + (durationMin + 120) * 60000);

  const candidates = await db.appointment.findMany({
    where: {
      doctorId,
      status: { notIn: ["CANCELLED", "NO_SHOW"] },
      scheduledAt: { gte: windowStart, lte: windowEnd },
      ...(excludeAppointmentId ? { id: { not: excludeAppointmentId } } : {}),
    },
    include: { patient: true, doctor: { include: { user: true } } },
  });

  const newStart = scheduledStart.getTime();
  const newEnd = newStart + durationMin * 60000;

  for (const existing of candidates) {
    const existingStart = existing.scheduledAt.getTime();
    const existingEnd = existingStart + (existing.durationMin || 30) * 60000;
    if (newStart < existingEnd && newEnd > existingStart) {
      const timeStr = existing.scheduledAt.toLocaleTimeString("en-IN", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
      });
      throw new Error(
        `Slot conflict: Dr. ${existing.doctor.user.firstName} ${existing.doctor.user.lastName} already has ${existing.patient.firstName} ${existing.patient.lastName} at ${timeStr}.`
      );
    }
  }
}

export async function createAppointment(data: {
  patientId?: string;
  patientName?: string;
  doctorId?: string;
  time: string;
  reason: string;
  date?: string;
  durationMin?: number;
  mode?: "CLINIC" | "VIDEO";
  notes?: string;
}) {
  const currentUser = await requirePermission("appointment:write");

  if (data.mode === "VIDEO" && !isVideoConsultationEnabled()) {
    throw new Error(
      "Video consultations are disabled until Telemedicine Practice Guidelines, 2020 controls are implemented and verified."
    );
  }
  const clinic = await getPrimaryClinic(prisma, currentUser.clinicId);
  if (!clinic) throw new Error("No clinic found.");

  const branch = await getPrimaryBranch(clinic.id);
  if (!branch) throw new Error("No branch found.");

  const doctor = data.doctorId
    ? await prisma.doctor.findUnique({ where: { id: data.doctorId } })
    : await prisma.doctor.findFirst({ where: { branchId: branch.id } });
  if (!doctor) throw new Error("No doctor found.");

  let patient = data.patientId
    ? await prisma.patient.findFirst({ where: { id: data.patientId, isArchived: false } })
    : null;

  if (!patient && data.patientName) {
    const nameParts = data.patientName.trim().split(" ");
    const firstName = nameParts[0] || "New";
    const lastName = nameParts.slice(1).join(" ") || "Patient";

    patient = await prisma.patient.findFirst({
      where: {
        clinicId: clinic.id,
        isArchived: false,
        firstName: { equals: firstName, mode: "insensitive" },
        lastName: { equals: lastName, mode: "insensitive" },
      },
    });

    if (!patient) {
      const count = await prisma.patient.count({ where: { clinicId: clinic.id } });
      patient = await prisma.patient.create({
        data: {
          clinicId: clinic.id,
          patientNumber: `PAT-${new Date().getFullYear()}-${String(count + 1).padStart(5, "0")}`,
          firstName,
          lastName,
          gender: "UNDISCLOSED",
          mobile: "N/A",
        },
      });
    }
  }

  if (!patient) throw new Error("Patient is required.");

  const durationMin = Math.max(5, Math.min(240, data.durationMin || 30));
  const scheduledDate = parseDateTime(data.date, data.time);

  const created = await prisma.$transaction(
    async (tx) => {
      await assertNoSlotConflict(tx, doctor.id, scheduledDate, durationMin);
      const count = await tx.appointment.count({ where: { branchId: branch.id } });

      for (let attempt = 0; attempt < 5; attempt++) {
        const appointmentNumber = `APT-${1040 + count + 1 + attempt}`;
        try {
          return await tx.appointment.create({
            data: {
              branchId: branch.id,
              patientId: patient!.id,
              doctorId: doctor.id,
              appointmentNumber,
              scheduledAt: scheduledDate,
              durationMin,
              mode: data.mode || "CLINIC",
              status: "CONFIRMED",
              reason: data.reason,
              notes: data.notes || undefined,
            },
          });
        } catch (err: any) {
          if (err?.code === "P2002" && attempt < 4) continue;
          throw err;
        }
      }
      throw new Error("Could not allocate unique appointment number.");
    },
    { isolationLevel: "Serializable" }
  );

  await logAudit("APPOINTMENT_CREATED", "Appointment", created.id, {
    appointmentNumber: created.appointmentNumber,
    patientId: patient.id,
    doctorId: doctor.id,
    scheduledAt: scheduledDate.toISOString(),
  });

  await createNotification(
    "New Appointment",
    `${patient.firstName} ${patient.lastName} has an appointment for ${scheduledDate.toLocaleDateString("en-IN")} at ${data.time}.`,
    "APPOINTMENT"
  );

  revalidatePath("/appointments");
  revalidatePath(`/patients/${patient.patientNumber}`);
  revalidatePath("/");
  return { id: created.id, appointmentNumber: created.appointmentNumber };
}

export async function updateAppointmentStatus(
  appointmentNumber: string,
  newStatus: string
) {
  await requirePermission("appointment:write");
  const statusMap: Record<string, any> = {
    Scheduled: "SCHEDULED",
    Confirmed: "CONFIRMED",
    "Checked in": "WAITING",
    Waiting: "WAITING",
    Completed: "COMPLETED",
    Cancelled: "CANCELLED",
    Reschedule: "CANCELLED",
    "No Show": "NO_SHOW",
  };
  const prismaStatus = statusMap[newStatus] || "CONFIRMED";

  const appointment = await prisma.appointment.findFirst({
    where: { appointmentNumber },
  });
  if (!appointment) throw new Error("Appointment not found");

  await prisma.appointment.update({
    where: { id: appointment.id },
    data: { status: prismaStatus },
  });

  await logAudit("APPOINTMENT_STATUS_UPDATED", "Appointment", appointment.id, {
    appointmentNumber,
    status: prismaStatus,
  });

  revalidatePath("/appointments");
  revalidatePath("/");
}

export async function rescheduleAppointment(
  appointmentNumber: string,
  newDate: string,
  newTime: string
) {
  await requirePermission("appointment:write");
  const appointment = await prisma.appointment.findFirst({
    where: { appointmentNumber },
    include: { patient: true },
  });
  if (!appointment) throw new Error("Appointment not found.");

  const scheduledDate = parseDateTime(newDate, newTime);
  await prisma.$transaction(
    async (tx) => {
      await assertNoSlotConflict(
        tx,
        appointment.doctorId,
        scheduledDate,
        appointment.durationMin || 30,
        appointment.id
      );

      await tx.appointment.update({
        where: { id: appointment.id },
        data: {
          scheduledAt: scheduledDate,
          status: "CONFIRMED",
        },
      });
    },
    { isolationLevel: "Serializable" }
  );

  await logAudit("APPOINTMENT_RESCHEDULED", "Appointment", appointment.id, {
    appointmentNumber,
    scheduledAt: scheduledDate.toISOString(),
  });

  revalidatePath("/appointments");
  revalidatePath(`/patients/${appointment.patient.patientNumber}`);
  revalidatePath("/");
}

export async function getTodayAppointmentCount() {
  const currentUser = await requirePermission("dashboard:view");
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);

  return prisma.appointment.count({
    where: {
      scheduledAt: { gte: today, lt: tomorrow },
      branch: { clinicId: currentUser.clinicId },
      patient: { isArchived: false },
    },
  });
}

export async function deleteAppointment(appointmentDbId: string) {
  const currentUser = await requirePermission("appointment:delete");
  const cleanId = (appointmentDbId || "").trim();
  if (!cleanId) {
    throw new Error("Invalid appointment ID.");
  }

  const existing = await prisma.appointment.findFirst({
    where: {
      id: cleanId,
      branch: { clinicId: currentUser.clinicId },
    },
    include: {
      patient: { select: { id: true, patientNumber: true } },
      treatment: { select: { id: true } },
      labOrders: { select: { id: true } },
      followUp: { select: { id: true } },
    },
  });

  if (!existing) {
    throw new Error("Appointment not found.");
  }

  if (existing.status === "COMPLETED") {
    throw new Error(
      "Completed appointments cannot be deleted to preserve clinical visit history."
    );
  }

  if (existing.treatment || existing.labOrders.length > 0) {
    throw new Error(
      "Cannot delete an appointment linked to recorded consultations or lab orders."
    );
  }

  await prisma.$transaction(async (tx) => {
    if (existing.followUp) {
      await tx.followUp.updateMany({
        where: { appointmentId: existing.id },
        data: { appointmentId: null },
      });
    }
    await tx.appointment.delete({
      where: { id: existing.id },
    });
  });

  await logAudit("APPOINTMENT_DELETED", "Appointment", existing.id, {
    appointmentNumber: existing.appointmentNumber,
    patientId: existing.patient.id,
    status: existing.status,
    scheduledAt: existing.scheduledAt.toISOString(),
  });

  revalidatePath("/appointments");
  revalidatePath(`/patients/${existing.patient.patientNumber}`);
  revalidatePath("/");
}
