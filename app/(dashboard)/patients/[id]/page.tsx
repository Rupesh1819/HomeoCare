import { getPatientById } from "@/app/actions/patients";
import { getClinicSettings } from "@/app/actions/settings";
import { PatientProfile } from "./PatientProfile";
import { notFound } from "next/navigation";
import { requirePageRole } from "@/lib/auth";
import type { TimelineEvent } from "@/components/ui/Timeline";

export default async function PatientProfilePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requirePageRole([
    "SUPER_ADMIN",
    "CLINIC_ADMIN",
    "DOCTOR",
    "RECEPTIONIST",
    "LAB_TECHNICIAN",
    "ACCOUNTANT",
  ]);

  const { id } = await params;
  const [patient, clinicSettings] = await Promise.all([
    getPatientById(id),
    getClinicSettings(),
  ]);

  if (!patient) {
    notFound();
  }

  const p: any = patient;

  const fmtDate = (d: Date) =>
    d.toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });

  const timelineRaw: { sortAt: number; event: TimelineEvent }[] = [];

  for (const t of p.treatments || []) {
    const docName = t.doctor ? `Dr. ${t.doctor.firstName} ${t.doctor.lastName}` : "Doctor";
    timelineRaw.push({
      sortAt: new Date(t.consultationDate).getTime(),
      event: {
        id: `tr-${t.id}`,
        kind: "treatment",
        title: `Treatment: ${t.diagnosis}`,
        description: `${t.medicine} ${t.potency}${t.dosage ? ` · ${t.dosage}` : ""}`,
        meta: `${fmtDate(new Date(t.consultationDate))} · ${docName}`,
      },
    });
  }

  for (const rx of p.prescriptions || []) {
    const docName = rx.doctor ? `Dr. ${rx.doctor.firstName} ${rx.doctor.lastName}` : "Doctor";
    const summary = (rx.items || [])
      .map((i: any) => `${i.medicine} ${i.potency}`)
      .join(", ");
    timelineRaw.push({
      sortAt: new Date(rx.createdAt).getTime(),
      event: {
        id: `rx-${rx.id}`,
        kind: "prescription",
        title: `Prescription ${rx.prescriptionNo}`,
        description: summary || rx.instructions || "Prescription issued",
        meta: `${fmtDate(new Date(rx.createdAt))} · ${docName}`,
      },
    });
  }

  for (const a of p.appointments || []) {
    const docName = a.doctor?.user
      ? `Dr. ${a.doctor.user.firstName} ${a.doctor.user.lastName}`
      : "Doctor";
    timelineRaw.push({
      sortAt: new Date(a.scheduledAt).getTime(),
      event: {
        id: `apt-${a.id}`,
        kind: "appointment",
        title: `Appointment (${a.status})`,
        description: a.reason || "Clinical consultation",
        meta: `${fmtDate(new Date(a.scheduledAt))} · ${docName}`,
      },
    });
  }

  for (const r of p.reports || []) {
    timelineRaw.push({
      sortAt: new Date(r.createdAt).getTime(),
      event: {
        id: `rep-${r.id}`,
        kind: "report",
        title: "Medical report uploaded",
        description: `${r.title} (${r.category})`,
        meta: `${fmtDate(new Date(r.createdAt))} · ${r.uploadedBy}`,
      },
    });
  }

  for (const l of p.labOrders || []) {
    timelineRaw.push({
      sortAt: new Date(l.orderedAt).getTime(),
      event: {
        id: `lab-${l.id}`,
        kind: "lab",
        title: `Lab order: ${l.labTest?.name || "Diagnostic Test"}`,
        description: `Status: ${l.status}${l.notes ? ` · ${l.notes}` : ""}`,
        meta: `${fmtDate(new Date(l.orderedAt))} · ${l.doctor ? `Dr. ${l.doctor.firstName} ${l.doctor.lastName}` : "Doctor"}`,
      },
    });
  }

  timelineRaw.sort((a, b) => b.sortAt - a.sortAt);

  const nextActiveFollowUp = (p.followUps || []).find(
    (f: any) => f.status !== "COMPLETED" && f.status !== "CANCELLED"
  );

  const serialized = {
    id: p.patientNumber,
    dbId: p.id,
    name: `${p.firstName} ${p.lastName}`,
    initials: `${p.firstName[0] || ""}${p.lastName[0] || ""}`.toUpperCase(),
    age: p.dateOfBirth
      ? Math.floor((Date.now() - p.dateOfBirth.getTime()) / (365.25 * 86400000))
      : 0,
    dateOfBirth: p.dateOfBirth ? p.dateOfBirth.toISOString().split("T")[0] : "",
    gender: p.gender === "MALE" ? "Male" : p.gender === "FEMALE" ? "Female" : "Other",
    mobile: p.mobile,
    email: p.email || "",
    condition: p.disease || p.chiefComplaint || "No condition noted",
    lastVisit: fmtDate(p.updatedAt),
    nextFollowUp: nextActiveFollowUp ? fmtDate(nextActiveFollowUp.dueAt) : "Not scheduled",
    status: nextActiveFollowUp
      ? nextActiveFollowUp.dueAt < new Date()
        ? "Emergency"
        : "Follow-up"
      : "Active",
    color: ["#dbeafe", "#dcfce7", "#f3e8ff", "#fee2e2", "#fef3c7", "#cffafe"][
      Math.abs(p.firstName.charCodeAt(0) || 0) % 6
    ],
    address: p.address || "",
    city: p.city || "",
    state: p.state || "",
    country: p.country || "India",
    chiefComplaint: p.chiefComplaint || "",
    symptoms: p.symptoms || "",
    disease: p.disease || "",
    allergyHistory: p.allergyHistory || "",
    familyHistory: p.familyHistory || "",
    previousTreatments: p.previousTreatments || "",
    emergencyName: p.emergencyName || "",
    emergencyRelation: p.emergencyRelation || "",
    emergencyMobile: p.emergencyMobile || "",
    clinicName: clinicSettings.name,
    branchName: clinicSettings.branchName,
    clinicPhone: clinicSettings.phone,
    clinicAddress: clinicSettings.branchAddress,
    operatingHours: clinicSettings.operatingHours,
    clinicRegNo: clinicSettings.registrationNumber,
    gstin: clinicSettings.gstin,
    treatments: (p.treatments || []).map((t: any) => ({
      id: t.id,
      date: fmtDate(t.consultationDate),
      symptoms: t.symptoms,
      diagnosis: t.diagnosis,
      medicine: t.medicine,
      potency: t.potency,
      dosage: t.dosage,
    })),
    appointments: (p.appointments || []).map((a: any) => ({
      id: a.id,
      date: fmtDate(a.scheduledAt),
      time: a.scheduledAt.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }),
      status: a.status,
      reason: a.reason || "",
      doctorName: a.doctor?.user ? `${a.doctor.user.firstName} ${a.doctor.user.lastName}` : "Doctor",
    })),
    prescriptions: (p.prescriptions || []).map((rx: any) => ({
      id: rx.id,
      prescriptionNo: rx.prescriptionNo,
      date: fmtDate(rx.createdAt),
      doctorName: rx.doctor ? `Dr. ${rx.doctor.firstName} ${rx.doctor.lastName}` : "Attending Clinician",
      doctorQualification: rx.doctor?.doctor?.qualification || "",
      doctorRegNo: rx.doctor?.doctor?.registrationNo || "",
      instructions: rx.instructions || "",
      followUpDate: rx.followUpDate ? fmtDate(rx.followUpDate) : "",
      items: (rx.items || []).map((i: any) => ({
        medicine: i.medicine,
        potency: i.potency,
        dosage: i.dosage,
      })),
    })),
    invoices: (p.invoices || []).map((inv: any) => ({
      id: inv.id,
      invoiceNumber: inv.invoiceNumber,
      date: fmtDate(inv.createdAt),
      consultationFee: Number(inv.consultationFee),
      medicineCharges: Number(inv.medicineCharges),
      labCharges: Number(inv.labCharges || 0),
      total: Number(inv.total),
      amount: `₹${Number(inv.total).toLocaleString("en-IN")}`,
      method: inv.payments?.[0]?.method || "CASH",
      status: inv.status === "PAID" ? "Paid" : inv.status === "PENDING" ? "Pending" : "Overdue",
    })),
    followUps: (p.followUps || []).map((f: any) => ({
      id: f.id,
      dueAt: fmtDate(f.dueAt),
      status: f.status,
      notes: f.notes || "",
    })),
    medicalReports: (p.reports || []).map((r: any) => ({
      id: r.id,
      title: r.title,
      category: r.category,
      date: fmtDate(r.createdAt),
      type: r.mimeType,
      url: null,
      storagePath: r.storagePath,
    })),
    labOrders: (p.labOrders || []).map((l: any) => ({
      id: l.id,
      testName: l.labTest?.name || "Diagnostic Test",
      category: l.labTest?.category || "Lab",
      price: Number(l.labTest?.price || 0),
      doctorName: l.doctor ? `Dr. ${l.doctor.firstName} ${l.doctor.lastName}` : "Doctor",
      status: l.status,
      notes: l.notes || "",
      reportUrl: l.reportUrl || null,
      reportStoragePath: l.reportStoragePath || null,
      orderedAt: fmtDate(l.orderedAt),
      completedAt: l.completedAt ? fmtDate(l.completedAt) : null,
    })),
    latestVitals: p.vitals?.[0]
      ? {
          bp: p.vitals[0].bp,
          heartRate: p.vitals[0].heartRate,
          weight: p.vitals[0].weight,
          temperature: p.vitals[0].temperature,
          recordedAt: fmtDate(p.vitals[0].recordedAt),
        }
      : null,
    timeline: timelineRaw.map((x) => x.event),
  };

  return (
    <PatientProfile
      patient={serialized}
      canDeletePatient={user.role === "SUPER_ADMIN"}
    />
  );
}
