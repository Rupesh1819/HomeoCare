"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertCircle,
  ArrowLeft,
  CalendarDays,
  Check,
  ChevronRight,
  FileCheck2,
  FileText,
  Mail,
  MoreHorizontal,
  Pencil,
  Phone,
  Pill,
  Plus,
  ReceiptText,
  Search,
  Download,
  ShieldCheck,
  Sparkles,
  Trash2,
  FlaskConical,
  Clock,
  Play,
  CheckCircle2,
  Printer,
  Stethoscope,
} from "lucide-react";
import { useAppStore } from "@/lib/store";
import { useRouter } from "next/navigation";
import { deletePatient } from "@/app/actions/patients";
import { createAppointment } from "@/app/actions/appointments";
import { amendTreatmentRecord } from "@/app/actions/amendments";
import { Panel } from "@/components/ui/Panel";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { Vital } from "@/components/ui/Vital";
import { Timeline, type TimelineEvent } from "@/components/ui/Timeline";
import { Modal } from "@/components/ui/Modal";
import { getSecureReportUrl } from "@/app/actions/upload";
import { recordExportAudit } from "@/app/actions/audit";
import { downloadPrescriptionPDF, downloadInvoicePDF, printInvoicePDF } from "@/lib/pdf";
import { EditPatientDrawer } from "@/components/patients/EditPatientDrawer";
import { AddTreatmentDrawer } from "@/components/patients/AddTreatmentDrawer";
import AddVitalsDrawer from "@/components/patients/AddVitalsDrawer";

type PatientData = {
  id: string;
  dbId: string;
  name: string;
  initials: string;
  age: number;
  dateOfBirth?: string;
  gender: string;
  mobile: string;
  email: string;
  condition: string;
  lastVisit: string;
  nextFollowUp: string;
  status: string;
  color: string;
  address: string;
  city: string;
  state: string;
  country?: string;
  chiefComplaint: string;
  symptoms?: string;
  disease: string;
  allergyHistory: string;
  familyHistory: string;
  previousTreatments?: string;
  emergencyName?: string;
  emergencyRelation?: string;
  emergencyMobile?: string;
  clinicName?: string;
  branchName?: string;
  clinicPhone?: string;
  clinicAddress?: string;
  operatingHours?: string;
  clinicRegNo?: string;
  gstin?: string;
  treatments: {
    id: string;
    date: string;
    symptoms: string;
    diagnosis: string;
    medicine: string;
    potency: string;
    dosage: string;
  }[];
  appointments: {
    id: string;
    date: string;
    time: string;
    status: string;
    reason: string;
    doctorName: string;
  }[];
  prescriptions: {
    id: string;
    prescriptionNo: string;
    date: string;
    doctorName: string;
    doctorQualification?: string;
    doctorRegNo?: string;
    instructions: string;
    followUpDate: string;
    items: { medicine: string; potency: string; dosage: string }[];
  }[];
  invoices: {
    id: string;
    invoiceNumber: string;
    date: string;
    consultationFee: number;
    medicineCharges: number;
    labCharges: number;
    total: number;
    amount: string;
    method: string;
    status: string;
  }[];
  followUps: {
    id: string;
    dueAt: string;
    status: string;
    notes: string;
  }[];
  medicalReports?: {
    id: string;
    title: string;
    category: string;
    date: string;
    type: string;
    url: string | null;
    storagePath?: string;
  }[];
  labOrders?: {
    id: string;
    testName: string;
    category: string;
    price: number;
    doctorName: string;
    status: string;
    notes: string;
    reportUrl: string | null;
    reportStoragePath: string | null;
    orderedAt: string;
    completedAt: string | null;
  }[];
  latestVitals?: {
    bp: string | null;
    heartRate: number | null;
    weight: number | null;
    temperature: number | null;
    recordedAt: string;
  } | null;
  timeline?: TimelineEvent[];
};

export function PatientProfile({
  patient,
  canDeletePatient = false,
}: {
  patient: PatientData;
  canDeletePatient?: boolean;
}) {
  const { notify } = useAppStore();
  const router = useRouter();
  const [editingPatient, setEditingPatient] = useState(false);
  const [addingTreatment, setAddingTreatment] = useState(false);
  const [addingVitals, setAddingVitals] = useState(false);
  const [schedulingAppt, setSchedulingAppt] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [savingAppt, setSavingAppt] = useState(false);
  const [amendingTreatment, setAmendingTreatment] = useState<{
    id: string;
    symptoms: string;
    diagnosis: string;
  } | null>(null);
  const [amendReason, setAmendReason] = useState("");
  const [savingAmend, setSavingAmend] = useState(false);
  const [tab, setTab] = useState("Overview");

  const tabs = [
    "Overview",
    "Treatments",
    "Appointments",
    "Prescriptions",
    "Lab Orders & Reports",
    "Medical Reports",
    "Billing",
    "Timeline",
  ];

  const handleScheduleAppointment = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setSavingAppt(true);
    try {
      await createAppointment({
        patientId: patient.dbId,
        date: String(form.get("date") || new Date().toISOString().split("T")[0]),
        time: String(form.get("time") || "10:30 AM"),
        reason: String(form.get("reason") || "Follow-up consultation"),
        mode: (form.get("mode") as "CLINIC" | "VIDEO") || "CLINIC",
      });
      notify("Appointment scheduled successfully.");
      setSchedulingAppt(false);
      router.refresh();
    } catch (err: any) {
      notify(`Failed to schedule: ${err.message || err}`);
    } finally {
      setSavingAppt(false);
    }
  };

  return (
    <div className="page-stack">
      <AddVitalsDrawer
        isOpen={addingVitals}
        onClose={() => setAddingVitals(false)}
        patientId={patient.dbId}
        onSuccess={() => {
          setAddingVitals(false);
          router.refresh();
        }}
      />

      <AddTreatmentDrawer
        isOpen={addingTreatment}
        onClose={() => setAddingTreatment(false)}
        onSuccess={() => {
          router.refresh();
        }}
        patientId={patient.dbId}
        patientName={patient.name}
      />

      <div className="profile-topline">
        <Link className="button button-ghost" href="/patients">
          <ArrowLeft size={17} /> Back to patients
        </Link>
        <div>
          <Link className="button button-secondary" href="/privacy">
            <ShieldCheck size={16} /> Consents &amp; Rights
          </Link>
          <button
            className="button button-secondary"
            onClick={() => setEditingPatient(true)}
          >
            <Pencil size={16} /> Edit record
          </button>
          {canDeletePatient && (
            <button
              className="button button-secondary"
              style={{ color: "var(--red-600)", borderColor: "var(--red-200)" }}
              disabled={isDeleting}
              onClick={async () => {
                if (
                  confirm(
                    `Are you sure you want to delete ${patient.name}? This will archive the patient and remove all pending lab orders, prescriptions, appointments, and follow-ups.`
                  )
                ) {
                  setIsDeleting(true);
                  try {
                    await deletePatient(patient.dbId);
                    notify("Patient and pending records deleted.");
                    router.push("/patients");
                  } catch (err: any) {
                    notify(`Failed to delete: ${err.message || err}`);
                    setIsDeleting(false);
                  }
                }
              }}
            >
              <Trash2 size={16} /> {isDeleting ? "Deleting..." : "Delete patient"}
            </button>
          )}
        </div>
      </div>

      <Panel className="profile-hero">
        <div className="profile-identity">
          <span className="profile-avatar" style={{ background: patient.color }}>
            {patient.initials}
          </span>
          <div>
            <span className="kicker">PATIENT RECORD</span>
            <h2>{patient.name}</h2>
            <p>
              {patient.id} · {patient.age} years · {patient.gender}
            </p>
          </div>
        </div>
        <div className="profile-facts">
          <span>
            <Phone size={17} />
            <small>CONTACT</small>
            <strong>{patient.mobile}</strong>
          </span>
          <span>
            <CalendarDays size={17} />
            <small>LAST VISIT</small>
            <strong>{patient.lastVisit}</strong>
          </span>
          <span>
            <Activity size={17} />
            <small>STATUS</small>
            <StatusBadge status={patient.status} />
          </span>
        </div>
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          <Link
            className="button button-primary"
            href={`/treatments?patientId=${patient.dbId}`}
          >
            <Stethoscope size={17} /> Start consultation
          </Link>
          <button
            className="button button-secondary"
            onClick={() => setSchedulingAppt(true)}
          >
            <CalendarDays size={17} /> Schedule follow-up
          </button>
        </div>
      </Panel>

      <div className="profile-tabs">
        {tabs.map((item) => (
          <button
            className={tab === item ? "active" : ""}
            onClick={() => setTab(item)}
            key={item}
          >
            {item}
          </button>
        ))}
      </div>

      {tab === "Overview" ? (
        <div className="profile-grid">
          <div className="page-stack">
            <Panel>
              <div className="panel-heading">
                <div>
                  <span className="panel-kicker">CLINICAL NOTE</span>
                  <h3>Clinical summary</h3>
                </div>
                <FileCheck2 size={20} />
              </div>
              <p className="clinical-summary">
                {patient.chiefComplaint ||
                  patient.symptoms ||
                  "No clinical notes recorded yet. Add a treatment to generate clinical summary."}
              </p>
              {patient.previousTreatments && (
                <p style={{ marginTop: 8, fontSize: "0.85rem", color: "var(--muted)" }}>
                  <strong>Previous treatments:</strong> {patient.previousTreatments}
                </p>
              )}
              <div className="clinical-tags">
                {patient.allergyHistory && patient.allergyHistory !== "None known" ? (
                  <span>
                    <AlertCircle size={14} /> Allergies: {patient.allergyHistory}
                  </span>
                ) : (
                  <span>
                    <ShieldCheck size={14} /> No known allergies
                  </span>
                )}
                <span>
                  <Check size={14} /> Active patient
                </span>
                <span>
                  <Sparkles size={14} /> Database verified
                </span>
              </div>
            </Panel>

            <Panel>
              <div className="panel-heading">
                <div>
                  <span className="panel-kicker">VITALS</span>
                  <h3>Latest observations</h3>
                </div>
                <button className="text-button" onClick={() => setAddingVitals(true)}>
                  <Plus size={14} /> Add vitals
                </button>
              </div>
              <div className="vitals-grid">
                <Vital label="Blood pressure" value={patient.latestVitals?.bp || "--"} unit="mmHg" />
                <Vital label="Heart rate" value={patient.latestVitals?.heartRate?.toString() || "--"} unit="bpm" />
                <Vital label="Weight" value={patient.latestVitals?.weight?.toString() || "--"} unit="kg" />
                <Vital label="Temperature" value={patient.latestVitals?.temperature?.toString() || "--"} unit="°F" />
              </div>
            </Panel>

            <Panel>
              <div className="panel-heading">
                <div>
                  <span className="panel-kicker">HISTORY</span>
                  <h3>Recent timeline</h3>
                </div>
                <div style={{ display: "flex", gap: "8px" }}>
                  <button
                    className="text-button"
                    onClick={() => setAddingTreatment(true)}
                  >
                    <Plus size={14} /> Add treatment
                  </button>
                  <button
                    className="text-button"
                    onClick={() => setTab("Timeline")}
                  >
                    Full timeline
                  </button>
                </div>
              </div>
              <Timeline events={(patient.timeline || []).slice(0, 4)} />
            </Panel>
          </div>

          <aside className="page-stack">
            <Panel className="condition-card">
              <span className="card-icon card-icon-red">
                <AlertCircle size={20} />
              </span>
              <span className="panel-kicker">PRIMARY CONDITION</span>
              <h3>{patient.condition}</h3>
              <button className="text-button" onClick={() => setTab("Treatments")}>
                View diagnosis <ChevronRight size={15} />
              </button>
            </Panel>

            <Panel className="followup-card">
              <span className="card-icon">
                <CalendarDays size={20} />
              </span>
              <span className="panel-kicker">NEXT FOLLOW-UP</span>
              <h3>{patient.nextFollowUp}</h3>
              <button
                className="button button-primary button-full"
                onClick={() => setSchedulingAppt(true)}
              >
                Manage appointment
              </button>
            </Panel>

            <Panel>
              <div className="panel-heading">
                <h3>Contact information</h3>
                <button
                  className="icon-button"
                  onClick={() => setEditingPatient(true)}
                  title="Edit contact"
                >
                  <Pencil size={17} />
                </button>
              </div>
              <div className="contact-list">
                <span>
                  <Phone size={16} />
                  <div>
                    <small>Mobile</small>
                    <strong>{patient.mobile}</strong>
                  </div>
                </span>
                <span>
                  <Mail size={16} />
                  <div>
                    <small>Email</small>
                    <strong>{patient.email || "Not provided"}</strong>
                  </div>
                </span>
                {patient.emergencyName && (
                  <span>
                    <ShieldCheck size={16} />
                    <div>
                      <small>Emergency ({patient.emergencyRelation || "Contact"})</small>
                      <strong>
                        {patient.emergencyName}
                        {patient.emergencyMobile ? ` · ${patient.emergencyMobile}` : ""}
                      </strong>
                    </div>
                  </span>
                )}
              </div>
            </Panel>
          </aside>
        </div>
      ) : tab === "Treatments" ? (
        <Panel>
          <div className="panel-heading">
            <div>
              <span className="panel-kicker">TREATMENT HISTORY</span>
              <h3>All treatments ({patient.treatments.length})</h3>
            </div>
            <button className="button button-primary" onClick={() => setAddingTreatment(true)}>
              <Plus size={16} /> Add treatment
            </button>
          </div>
          {patient.treatments.length > 0 ? (
            <div className="data-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Symptoms</th>
                    <th>Diagnosis</th>
                    <th>Medicine</th>
                    <th>Potency</th>
                    <th>Dosage</th>
                    <th style={{ textAlign: "right" }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {patient.treatments.map((t) => (
                    <tr key={t.id}>
                      <td>{t.date}</td>
                      <td>{t.symptoms}</td>
                      <td>{t.diagnosis}</td>
                      <td>{t.medicine}</td>
                      <td>{t.potency}</td>
                      <td>{t.dosage}</td>
                      <td style={{ textAlign: "right" }}>
                        <button
                          className="button button-secondary button-sm"
                          onClick={() => {
                            setAmendingTreatment({
                              id: t.id,
                              symptoms: t.symptoms,
                              diagnosis: t.diagnosis,
                            });
                            setAmendReason("");
                          }}
                        >
                          <Pencil size={13} /> Amend
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="empty-state" style={{ padding: "40px", textAlign: "center", background: "var(--surface-raised)", borderRadius: "8px" }}>
              <Activity size={32} color="var(--muted)" style={{ margin: "0 auto 12px" }} />
              <h3>No treatments yet</h3>
              <p style={{ color: "var(--muted)", fontSize: "14px", marginTop: "4px" }}>
                This patient doesn&apos;t have any clinical treatments logged.
              </p>
            </div>
          )}
        </Panel>
      ) : tab === "Appointments" ? (
        <Panel>
          <div className="panel-heading">
            <div>
              <span className="panel-kicker">APPOINTMENT HISTORY</span>
              <h3>All appointments ({patient.appointments.length})</h3>
            </div>
            <button className="button button-primary" onClick={() => setSchedulingAppt(true)}>
              <Plus size={16} /> Schedule appointment
            </button>
          </div>
          {patient.appointments.length > 0 ? (
            <div className="data-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Time</th>
                    <th>Doctor</th>
                    <th>Reason</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {patient.appointments.map((a) => (
                    <tr key={a.id}>
                      <td>{a.date}</td>
                      <td>{a.time}</td>
                      <td>{a.doctorName}</td>
                      <td>{a.reason || "—"}</td>
                      <td>
                        <StatusBadge status={a.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="empty-state" style={{ padding: "40px", textAlign: "center", background: "var(--surface-raised)", borderRadius: "8px" }}>
              <CalendarDays size={32} color="var(--muted)" style={{ margin: "0 auto 12px" }} />
              <h3>No appointments yet</h3>
              <p style={{ color: "var(--muted)", fontSize: "14px", marginTop: "4px" }}>
                Schedule an in-clinic or video consultation for this patient.
              </p>
            </div>
          )}
        </Panel>
      ) : tab === "Prescriptions" ? (
        <Panel>
          <div className="panel-heading">
            <div>
              <span className="panel-kicker">PRESCRIPTIONS</span>
              <h3>Issued prescriptions ({patient.prescriptions.length})</h3>
            </div>
            <Link href="/prescriptions" className="button button-primary">
              <Plus size={16} /> New prescription
            </Link>
          </div>
          {patient.prescriptions.length > 0 ? (
            <div className="data-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Rx No</th>
                    <th>Date</th>
                    <th>Doctor</th>
                    <th>Medicines</th>
                    <th>Follow-up</th>
                    <th style={{ textAlign: "right" }}>PDF</th>
                  </tr>
                </thead>
                <tbody>
                  {patient.prescriptions.map((rx) => (
                    <tr key={rx.id}>
                      <td><strong>{rx.prescriptionNo}</strong></td>
                      <td>{rx.date}</td>
                      <td>{rx.doctorName}</td>
                      <td>
                        {rx.items.map((item, idx) => (
                          <div key={idx} style={{ fontSize: "0.85rem" }}>
                            <strong>{item.medicine}</strong> ({item.potency}) — {item.dosage}
                          </div>
                        ))}
                      </td>
                      <td>{rx.followUpDate || "—"}</td>
                      <td style={{ textAlign: "right" }}>
                        <button
                          className="button button-secondary button-sm"
                          onClick={() => {
                            downloadPrescriptionPDF({
                              clinicName: patient.clinicName || "",
                              branchName: patient.branchName || "",
                              clinicAddress: patient.clinicAddress || "",
                              timings: patient.operatingHours || "",
                              doctorName: rx.doctorName,
                              doctorDegrees: rx.doctorQualification
                                ? [rx.doctorQualification]
                                : [],
                              doctorReg: rx.doctorRegNo || "",
                              clinicPhone: patient.clinicPhone || "",
                              patientName: patient.name,
                              patientAge: patient.age,
                              patientGender: patient.gender,
                              patientId: patient.id,
                              date: rx.date,
                              diagnosis: patient.condition,
                              items: rx.items,
                              instructions: rx.instructions,
                              followUpDate: rx.followUpDate,
                            });
                            void recordExportAudit({
                              format: "PDF",
                              module: "Prescription",
                              entityId: rx.id,
                            }).catch(() => {});
                            notify(`Downloaded ${rx.prescriptionNo}.pdf`);
                          }}
                        >
                          <Download size={14} /> PDF
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="empty-state" style={{ padding: "40px", textAlign: "center", background: "var(--surface-raised)", borderRadius: "8px" }}>
              <Pill size={32} color="var(--muted)" style={{ margin: "0 auto 12px" }} />
              <h3>No prescriptions yet</h3>
              <p style={{ color: "var(--muted)", fontSize: "14px", marginTop: "4px" }}>
                Create a prescription in Prescription Studio to view it here.
              </p>
            </div>
          )}
        </Panel>
      ) : tab === "Lab Orders & Reports" ? (
        <Panel>
          <div className="panel-heading">
            <div>
              <span className="panel-kicker">DIAGNOSTICS</span>
              <h3>Prescribed Lab Tests ({patient.labOrders?.length || 0})</h3>
            </div>
            <Link href="/lab-dashboard" className="button button-secondary">
              <FlaskConical size={16} /> Open Lab Dashboard
            </Link>
          </div>
          {patient.labOrders && patient.labOrders.length > 0 ? (
            <div className="data-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Ordered Date</th>
                    <th>Test Name</th>
                    <th>Category</th>
                    <th>Prescribed By</th>
                    <th>Status</th>
                    <th>Notes</th>
                    <th style={{ textAlign: "right" }}>Report</th>
                  </tr>
                </thead>
                <tbody>
                  {patient.labOrders.map((order) => (
                    <tr key={order.id}>
                      <td>{order.orderedAt}</td>
                      <td><strong>{order.testName}</strong></td>
                      <td>
                        <span className="badge badge-neutral" style={{ fontSize: "0.75rem" }}>
                          {order.category}
                        </span>
                      </td>
                      <td>{order.doctorName}</td>
                      <td>
                        {order.status === "PENDING" && (
                          <span className="badge" style={{ background: "#fff7ed", color: "#c2410c" }}>
                            <Clock size={12} /> Pending
                          </span>
                        )}
                        {order.status === "IN_PROGRESS" && (
                          <span className="badge" style={{ background: "#eff6ff", color: "#1d4ed8" }}>
                            <Play size={12} /> In Progress
                          </span>
                        )}
                        {order.status === "COMPLETED" && (
                          <span className="badge" style={{ background: "#ecfdf5", color: "#047857" }}>
                            <CheckCircle2 size={12} /> Completed
                          </span>
                        )}
                      </td>
                      <td style={{ fontSize: "0.85rem", color: "var(--text-muted)" }}>
                        {order.notes || "—"}
                      </td>
                      <td style={{ textAlign: "right" }}>
                        {order.status === "COMPLETED" ? (
                          order.reportUrl && order.reportUrl !== "#" ? (
                            <a
                              href={order.reportUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="button button-secondary button-sm"
                            >
                              <Search size={14} /> View Report
                            </a>
                          ) : order.reportStoragePath ? (
                            <button
                              className="button button-secondary button-sm"
                              onClick={async () => {
                                const res = await getSecureReportUrl(order.reportStoragePath!);
                                if (res.success && res.url) window.open(res.url, "_blank");
                                else notify(res.error || "Failed to open report");
                              }}
                            >
                              <Search size={14} /> View Report
                            </button>
                          ) : (
                            <span style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>Done</span>
                          )
                        ) : (
                          <span style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>Awaiting results</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="empty-state" style={{ padding: "40px", textAlign: "center", background: "var(--surface-raised)", borderRadius: "8px" }}>
              <FlaskConical size={32} color="var(--muted)" style={{ margin: "0 auto 12px" }} />
              <h3>No Lab Orders</h3>
              <p style={{ color: "var(--muted)", fontSize: "14px", marginTop: "4px" }}>
                No lab tests have been prescribed for this patient yet.
              </p>
            </div>
          )}
        </Panel>
      ) : tab === "Medical Reports" ? (
        <Panel>
          <div className="panel-heading">
            <div>
              <span className="panel-kicker">DOCUMENTS</span>
              <h3>Medical Reports ({patient.medicalReports?.length || 0})</h3>
            </div>
            <Link href="/reports" className="button button-secondary">Go to documents center</Link>
          </div>
          {patient.medicalReports && patient.medicalReports.length > 0 ? (
            <div className="document-grid">
              {patient.medicalReports.map((file) => (
                <article className="document-card" key={file.id}>
                  <div className="document-preview">
                    <FileText size={34} />
                    <span>{file.type.split("/").pop() || "FILE"}</span>
                  </div>
                  <div className="document-info">
                    <span className="panel-kicker">{file.category}</span>
                    <h3>{file.title}</h3>
                    <p>
                      {patient.name} · {file.date}
                    </p>
                  </div>
                  <div className="document-actions">
                    <button
                      className="icon-button"
                      onClick={async () => {
                        if (file.url && file.url !== "#") {
                          window.open(file.url, "_blank");
                        } else if (file.storagePath) {
                          const res = await getSecureReportUrl(file.storagePath);
                          if (res.success && res.url) window.open(res.url, "_blank");
                          else notify(res.error || "Preview failed");
                        } else {
                          notify(`${file.title} opened in secure preview.`);
                        }
                      }}
                      title="Preview"
                    >
                      <Search size={16} />
                    </button>
                    <button
                      className="icon-button"
                      onClick={async () => {
                        if (file.url && file.url !== "#") {
                          window.open(file.url, "_blank");
                        } else if (file.storagePath) {
                          const res = await getSecureReportUrl(file.storagePath, true);
                          if (res.success && res.url) window.open(res.url, "_blank");
                          else notify(res.error || "Download failed");
                        } else {
                          notify(`${file.title} downloaded.`);
                        }
                      }}
                      title="Download"
                    >
                      <Download size={16} />
                    </button>
                    <button className="icon-button" title="More">
                      <MoreHorizontal size={16} />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="empty-state" style={{ padding: "40px", textAlign: "center", background: "var(--surface-raised)", borderRadius: "8px" }}>
              <FileText size={32} color="var(--muted)" style={{ margin: "0 auto 12px" }} />
              <h3>No Medical Reports</h3>
              <p style={{ color: "var(--muted)", fontSize: "14px", marginTop: "4px" }}>
                Uploaded scans, lab PDFs, and external documents will appear here.
              </p>
            </div>
          )}
        </Panel>
      ) : tab === "Billing" ? (
        <Panel>
          <div className="panel-heading">
            <div>
              <span className="panel-kicker">FINANCIALS</span>
              <h3>Invoices &amp; Payments ({patient.invoices.length})</h3>
            </div>
            <Link href="/billing" className="button button-secondary">Open Billing Center</Link>
          </div>
          {patient.invoices.length > 0 ? (
            <div className="data-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Invoice No</th>
                    <th>Date</th>
                    <th>Breakdown</th>
                    <th>Total</th>
                    <th>Method</th>
                    <th>Status</th>
                    <th style={{ textAlign: "right" }}>Receipt</th>
                  </tr>
                </thead>
                <tbody>
                  {patient.invoices.map((inv) => (
                    <tr key={inv.id}>
                      <td><strong>{inv.invoiceNumber}</strong></td>
                      <td>{inv.date}</td>
                      <td style={{ fontSize: "0.82rem", color: "var(--text-muted)" }}>
                        Doc: ₹{inv.consultationFee} | Med: ₹{inv.medicineCharges}
                        {inv.labCharges > 0 ? ` | Lab: ₹${inv.labCharges}` : ""}
                      </td>
                      <td><strong>{inv.amount}</strong></td>
                      <td><span className="badge badge-neutral">{inv.method}</span></td>
                      <td><StatusBadge status={inv.status} /></td>
                      <td style={{ textAlign: "right" }}>
                        <div className="row-actions" style={{ justifyContent: "flex-end", gap: 6 }}>
                          <button
                            className="icon-button"
                            title="Download PDF"
                            onClick={() => {
                              downloadInvoicePDF({
                                invoiceNumber: inv.invoiceNumber,
                                clinicName: patient.clinicName || "",
                                branchName: patient.branchName || "",
                                patientName: patient.name,
                                date: inv.date,
                                consultationFee: inv.consultationFee,
                                medicineCharges: inv.medicineCharges,
                                labCharges: inv.labCharges,
                                amount: inv.amount,
                                method: inv.method,
                                status: inv.status,
                                gstin: patient.gstin,
                              });
                              void recordExportAudit({
                                format: "PDF",
                                module: "Invoice",
                                entityId: inv.id,
                              }).catch(() => {});
                            }}
                          >
                            <Download size={15} />
                          </button>
                          <button
                            className="icon-button"
                            title="Print Invoice"
                            onClick={() => {
                              printInvoicePDF({
                                invoiceNumber: inv.invoiceNumber,
                                clinicName: patient.clinicName || "",
                                branchName: patient.branchName || "",
                                patientName: patient.name,
                                date: inv.date,
                                consultationFee: inv.consultationFee,
                                medicineCharges: inv.medicineCharges,
                                labCharges: inv.labCharges,
                                amount: inv.amount,
                                method: inv.method,
                                status: inv.status,
                                gstin: patient.gstin,
                              });
                              void recordExportAudit({
                                format: "PRINT",
                                module: "Invoice",
                                entityId: inv.id,
                              }).catch(() => {});
                            }}
                          >
                            <Printer size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="empty-state" style={{ padding: "40px", textAlign: "center", background: "var(--surface-raised)", borderRadius: "8px" }}>
              <ReceiptText size={32} color="var(--muted)" style={{ margin: "0 auto 12px" }} />
              <h3>No Invoices</h3>
              <p style={{ color: "var(--muted)", fontSize: "14px", marginTop: "4px" }}>
                No billing invoices have been generated for this patient yet.
              </p>
            </div>
          )}
        </Panel>
      ) : (
        <Panel>
          <div className="panel-heading">
            <div>
              <span className="panel-kicker">CHRONOLOGICAL LOG</span>
              <h3>Complete Clinical Timeline ({patient.timeline?.length || 0})</h3>
            </div>
            <button className="button button-primary" onClick={() => setAddingTreatment(true)}>
              <Plus size={16} /> Add treatment
            </button>
          </div>
          <Timeline events={patient.timeline || []} />
        </Panel>
      )}

      {editingPatient && (
        <EditPatientDrawer
          patient={patient}
          onClose={() => setEditingPatient(false)}
        />
      )}

      {schedulingAppt && (
        <Modal
          title={`Schedule appointment · ${patient.name}`}
          onClose={() => setSchedulingAppt(false)}
        >
          <form className="form-stack" onSubmit={handleScheduleAppointment}>
            <div className="form-grid">
              <label>
                Date
                <input
                  type="date"
                  name="date"
                  defaultValue={new Date().toISOString().split("T")[0]}
                  required
                />
              </label>
              <label>
                Time
                <select name="time" defaultValue="10:30 AM">
                  <option>09:30 AM</option>
                  <option>10:30 AM</option>
                  <option>11:30 AM</option>
                  <option>02:00 PM</option>
                  <option>04:30 PM</option>
                  <option>05:30 PM</option>
                  <option>06:30 PM</option>
                </select>
              </label>
            </div>
            <label>
              Consultation Mode
              <select name="mode" defaultValue="CLINIC">
                <option value="CLINIC">In-Clinic Visit</option>
                <option value="VIDEO" disabled>
                  Video Consultation (Disabled — Telemedicine v2)
                </option>
              </select>
            </label>
            <label>
              Reason
              <input
                name="reason"
                defaultValue={patient.condition !== "No condition noted" ? `${patient.condition} follow-up` : "Follow-up consultation"}
                required
              />
            </label>
            <div className="modal-actions">
              <button
                type="button"
                className="button button-secondary"
                onClick={() => setSchedulingAppt(false)}
                disabled={savingAppt}
              >
                Cancel
              </button>
              <button type="submit" className="button button-primary" disabled={savingAppt}>
                {savingAppt ? "Scheduling..." : "Confirm Appointment"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {amendingTreatment && (
        <Modal
          title={`Amend Clinical Record · ${patient.name}`}
          onClose={() => setAmendingTreatment(null)}
        >
          <form
            className="form-stack"
            onSubmit={async (e) => {
              e.preventDefault();
              setSavingAmend(true);
              try {
                const res = await amendTreatmentRecord({
                  treatmentId: amendingTreatment.id,
                  symptoms: amendingTreatment.symptoms,
                  diagnosis: amendingTreatment.diagnosis,
                  reason: amendReason,
                });
                if (res.success) {
                  notify(`Treatment amended (v${res.version}).`);
                  setAmendingTreatment(null);
                  router.refresh();
                } else {
                  notify(res.error || "Amendment blocked.");
                }
              } finally {
                setSavingAmend(false);
              }
            }}
          >
            <label>
              Updated Symptoms
              <input
                value={amendingTreatment.symptoms}
                onChange={(e) =>
                  setAmendingTreatment({ ...amendingTreatment, symptoms: e.target.value })
                }
                required
              />
            </label>
            <label>
              Updated Diagnosis
              <input
                value={amendingTreatment.diagnosis}
                onChange={(e) =>
                  setAmendingTreatment({ ...amendingTreatment, diagnosis: e.target.value })
                }
                required
              />
            </label>
            <label>
              Reason for Amendment (Mandatory Audit Trail) *
              <textarea
                rows={2}
                value={amendReason}
                onChange={(e) => setAmendReason(e.target.value)}
                placeholder="Explain clinical correction (min 5 characters)..."
                required
              />
            </label>
            <div className="modal-actions">
              <button
                type="button"
                className="button button-secondary"
                onClick={() => setAmendingTreatment(null)}
              >
                Cancel
              </button>
              <button type="submit" className="button button-primary" disabled={savingAmend}>
                {savingAmend ? "Saving..." : "Save Versioned Amendment"}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
