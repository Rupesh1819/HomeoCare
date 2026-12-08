"use client";

import { useState, useTransition, type FormEvent } from "react";
import {
  Building2,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  Clock,
  Loader2,
  Plus,
  Stethoscope,
  Trash2,
  UserCheck,
  Video,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAppStore } from "@/lib/store";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { Modal } from "@/components/ui/Modal";
import {
  createAppointment,
  deleteAppointment,
  getAppointments,
  rescheduleAppointment,
  updateAppointmentStatus,
  type AppointmentViewMode,
} from "@/app/actions/appointments";

type AppointmentData = {
  id: string;
  dbId: string;
  tokenNumber: number | null;
  patientId?: string;
  patientNumber?: string;
  patient: string;
  patientMobile?: string;
  doctorId?: string;
  doctor: string;
  dateIso: string;
  dateLabel: string;
  time: string;
  durationMin: number;
  mode: string;
  status: string;
  rawStatus?: string;
  reason: string;
  notes?: string;
};

type DoctorOption = {
  id: string;
  name: string;
  specialization: string;
  consultationFee: number;
};

type PatientOption = {
  dbId: string;
  id: string;
  name: string;
  mobile: string;
};

const TIME_SLOTS = [
  "09:00 AM",
  "09:30 AM",
  "10:00 AM",
  "10:30 AM",
  "11:00 AM",
  "11:30 AM",
  "12:00 PM",
  "12:30 PM",
  "02:00 PM",
  "02:30 PM",
  "03:00 PM",
  "03:30 PM",
  "04:00 PM",
  "04:30 PM",
  "05:00 PM",
  "05:30 PM",
  "06:00 PM",
  "06:30 PM",
  "07:00 PM",
  "07:30 PM",
  "08:00 PM",
];

export function AppointmentSchedule({
  appointments: initial,
  doctors = [],
  patients = [],
  initialDateIso,
}: {
  appointments: AppointmentData[];
  doctors?: DoctorOption[];
  patients?: PatientOption[];
  initialDateIso?: string;
}) {
  const { notify } = useAppStore();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [appointments, setAppointments] = useState<AppointmentData[]>(initial);
  const [currentDateIso, setCurrentDateIso] = useState(
    initialDateIso || new Date().toISOString().split("T")[0]
  );
  const [viewMode, setViewMode] = useState<AppointmentViewMode>("day");
  const [doctorFilter, setDoctorFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");

  // Create Modal
  const [showForm, setShowForm] = useState(false);
  const [selectedPatientId, setSelectedPatientId] = useState("");
  const [customPatientName, setCustomPatientName] = useState("");
  const [saving, setSaving] = useState(false);

  // Reschedule Modal
  const [reschedulingAppt, setReschedulingAppt] = useState<AppointmentData | null>(
    null
  );
  const [deletingDbId, setDeletingDbId] = useState<string | null>(null);

  const loadSchedule = (
    nextDateIso: string,
    nextView: AppointmentViewMode,
    nextDoctorId: string
  ) => {
    startTransition(async () => {
      try {
        const data = await getAppointments({
          dateIso: nextDateIso,
          view: nextView,
          doctorId: nextDoctorId,
        });
        setAppointments(data);
      } catch (err: any) {
        notify(`Failed to load schedule: ${err?.message || err}`);
      }
    });
  };

  const shiftDate = (direction: -1 | 1) => {
    const d = new Date(`${currentDateIso}T00:00:00`);
    if (viewMode === "day") d.setDate(d.getDate() + direction);
    else if (viewMode === "week") d.setDate(d.getDate() + direction * 7);
    else d.setMonth(d.getMonth() + direction);
    const nextIso = d.toISOString().split("T")[0];
    setCurrentDateIso(nextIso);
    loadSchedule(nextIso, viewMode, doctorFilter);
  };

  const goToday = () => {
    const todayIso = new Date().toISOString().split("T")[0];
    setCurrentDateIso(todayIso);
    loadSchedule(todayIso, viewMode, doctorFilter);
  };

  const handleViewChange = (nextView: AppointmentViewMode) => {
    setViewMode(nextView);
    loadSchedule(currentDateIso, nextView, doctorFilter);
  };

  const handleDoctorFilterChange = (nextDocId: string) => {
    setDoctorFilter(nextDocId);
    loadSchedule(currentDateIso, viewMode, nextDocId);
  };

  const handleStatusTransition = async (id: string, nextStatus: string) => {
    try {
      await updateAppointmentStatus(id, nextStatus);
      setAppointments((prev) =>
        prev.map((a) => (a.id === id ? { ...a, status: nextStatus } : a))
      );
      notify(`Appointment ${id} marked ${nextStatus}.`);
      router.refresh();
    } catch (err: any) {
      notify(err?.message || "Failed to update appointment.");
    }
  };

  const handleDeleteAppointment = async (appointment: AppointmentData) => {
    if (
      !window.confirm(
        `Delete appointment ${appointment.id} for ${appointment.patient} (${appointment.time})? This action is logged in the audit trail.`
      )
    ) {
      return;
    }
    setDeletingDbId(appointment.dbId);
    try {
      await deleteAppointment(appointment.dbId);
      setAppointments((prev) => prev.filter((a) => a.dbId !== appointment.dbId));
      notify(`Appointment ${appointment.id} deleted.`);
      router.refresh();
    } catch (err: any) {
      notify(err?.message || "Failed to delete appointment.");
    } finally {
      setDeletingDbId(null);
    }
  };

  const handleAdd = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    if (!selectedPatientId && !customPatientName.trim()) {
      notify("Please select an existing patient or enter a patient name.");
      return;
    }

    setSaving(true);
    try {
      const targetDate = String(data.get("date") || currentDateIso);
      await createAppointment({
        patientId: selectedPatientId || undefined,
        patientName: !selectedPatientId ? customPatientName.trim() : undefined,
        doctorId: String(data.get("doctorId") || "") || undefined,
        date: targetDate,
        time: String(data.get("time") || "10:30 AM"),
        durationMin: Number(data.get("durationMin") || 30),
        mode: (data.get("mode") as "CLINIC" | "VIDEO") || "CLINIC",
        reason: String(data.get("reason") || "Consultation"),
        notes: String(data.get("notes") || "") || undefined,
      });
      setShowForm(false);
      setSelectedPatientId("");
      setCustomPatientName("");
      notify("Appointment scheduled and confirmation queued.");
      setCurrentDateIso(targetDate);
      loadSchedule(targetDate, viewMode, doctorFilter);
      router.refresh();
    } catch (err: any) {
      notify(err?.message || "Failed to create appointment.");
    } finally {
      setSaving(false);
    }
  };

  const handleRescheduleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!reschedulingAppt) return;
    const data = new FormData(e.currentTarget);
    setSaving(true);
    try {
      const newDate = String(data.get("date") || reschedulingAppt.dateIso);
      const newTime = String(data.get("time") || reschedulingAppt.time);
      await rescheduleAppointment(reschedulingAppt.id, newDate, newTime);
      notify(`Appointment ${reschedulingAppt.id} rescheduled.`);
      setReschedulingAppt(null);
      loadSchedule(currentDateIso, viewMode, doctorFilter);
      router.refresh();
    } catch (err: any) {
      notify(err?.message || "Failed to reschedule appointment.");
    } finally {
      setSaving(false);
    }
  };

  const visibleAppointments = appointments.filter(
    (a) => statusFilter === "ALL" || a.status.toUpperCase() === statusFilter
  );

  const waitingQueue = appointments.filter((a) => a.status === "Waiting");

  const headerDateLabel = (() => {
    const d = new Date(`${currentDateIso}T00:00:00`);
    if (viewMode === "day") {
      return d.toLocaleDateString("en-IN", {
        weekday: "short",
        day: "numeric",
        month: "long",
        year: "numeric",
      });
    }
    if (viewMode === "week") {
      const start = new Date(d);
      start.setDate(d.getDate() - d.getDay());
      const end = new Date(start);
      end.setDate(start.getDate() + 6);
      return `${start.toLocaleDateString("en-IN", { day: "numeric", month: "short" })} – ${end.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}`;
    }
    return d.toLocaleDateString("en-IN", { month: "long", year: "numeric" });
  })();

  return (
    <>
      <div className="calendar-toolbar" style={{ flexWrap: "wrap", gap: "10px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
          <button
            type="button"
            className="icon-button"
            onClick={() => shiftDate(-1)}
            title="Previous"
          >
            <ChevronRight className="rotate-180" size={17} />
          </button>
          <strong style={{ minWidth: "160px", textAlign: "center" }}>
            {headerDateLabel}
          </strong>
          <button
            type="button"
            className="icon-button"
            onClick={() => shiftDate(1)}
            title="Next"
          >
            <ChevronRight size={17} />
          </button>
          <button
            type="button"
            className="button button-secondary button-sm"
            onClick={goToday}
          >
            Today
          </button>
        </div>

        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
          {doctors.length > 0 && (
            <select
              value={doctorFilter}
              onChange={(e) => handleDoctorFilterChange(e.target.value)}
              style={{ minWidth: "160px" }}
            >
              <option value="ALL">All Doctors</option>
              {doctors.map((doc) => (
                <option key={doc.id} value={doc.id}>
                  {doc.name}
                </option>
              ))}
            </select>
          )}

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="ALL">All Statuses</option>
            <option value="CONFIRMED">Confirmed</option>
            <option value="WAITING">Waiting (OPD)</option>
            <option value="COMPLETED">Completed</option>
            <option value="CANCELLED">Cancelled</option>
            <option value="NO SHOW">No Show</option>
          </select>

          <div className="segmented-control">
            {(["day", "week", "month"] as AppointmentViewMode[]).map((item) => (
              <button
                type="button"
                className={viewMode === item ? "active" : ""}
                onClick={() => handleViewChange(item)}
                key={item}
              >
                {item[0].toUpperCase() + item.slice(1)}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Live OPD Waiting Queue Bar */}
      {waitingQueue.length > 0 && (
        <div
          style={{
            marginTop: "12px",
            marginBottom: "12px",
            padding: "12px 14px",
            borderRadius: "10px",
            border: "1px solid #fed7aa",
            background: "#fff7ed",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "10px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <Clock size={16} style={{ color: "#c2410c" }} />
            <strong style={{ color: "#9a3412", fontSize: "0.875rem" }}>
              OPD Waiting Queue ({waitingQueue.length}):
            </strong>
            <span style={{ fontSize: "0.85rem", color: "#9a3412" }}>
              {waitingQueue
                .map((w) => `${w.tokenNumber ? `#${w.tokenNumber} ` : ""}${w.patient}`)
                .join(" → ")}
            </span>
          </div>
          <button
            type="button"
            className="button button-primary button-sm"
            onClick={() => handleStatusTransition(waitingQueue[0].id, "Completed")}
          >
            <CheckCircle2 size={14} /> Complete Next (#{waitingQueue[0].tokenNumber || 1})
          </button>
        </div>
      )}

      <div className="schedule-list" style={{ opacity: isPending ? 0.6 : 1 }}>
        {isPending && (
          <div style={{ display: "flex", alignItems: "center", gap: "8px", padding: "8px 0", color: "var(--muted)", fontSize: "0.85rem" }}>
            <Loader2 size={15} className="spin-icon" /> Loading schedule...
          </div>
        )}
        {visibleAppointments.length === 0 && !isPending && (
          <div style={{ padding: "2rem", textAlign: "center", color: "var(--muted)" }}>
            No appointments found for this {viewMode}.
          </div>
        )}
        {visibleAppointments.map((appointment) => (
          <div
            className={`schedule-card status-${appointment.status.toLowerCase().replace(" ", "-")}`}
            key={appointment.dbId}
          >
            <div className="schedule-time">
              <strong>{appointment.time}</strong>
              <span>
                {appointment.mode === "Video" ? (
                  <Video size={15} />
                ) : (
                  <Building2 size={15} />
                )}
                {viewMode !== "day" ? `${appointment.dateLabel} · ` : ""}
                {appointment.mode}
              </span>
            </div>
            <span className="avatar">
              {appointment.tokenNumber ? `#${appointment.tokenNumber}` : appointment.patient.split(" ").map((p) => p[0]).join("").slice(0, 2)}
            </span>
            <div className="schedule-copy">
              <div>
                {appointment.patientNumber ? (
                  <Link href={`/patients/${appointment.patientNumber}`}>
                    <strong>{appointment.patient}</strong>
                  </Link>
                ) : (
                  <strong>{appointment.patient}</strong>
                )}
                <StatusBadge status={appointment.status} />
              </div>
              <span>
                {appointment.reason} · {appointment.doctor} ({appointment.durationMin}m)
              </span>
            </div>
            <div className="schedule-actions" style={{ flexWrap: "wrap", gap: "6px" }}>
              {appointment.status !== "Completed" && appointment.status !== "Cancelled" && appointment.patientId && (
                <Link
                  href={`/treatments?patientId=${appointment.patientId}&appointmentId=${appointment.dbId}`}
                  className="button button-small button-secondary"
                  title="Start 1-step consultation for this patient"
                >
                  <Stethoscope size={14} /> Consult
                </Link>
              )}
              {(appointment.status === "Confirmed" || appointment.status === "Scheduled") && (
                <button
                  type="button"
                  className="button button-small button-primary"
                  onClick={() => handleStatusTransition(appointment.id, "Waiting")}
                >
                  <UserCheck size={14} /> Check in
                </button>
              )}
              {appointment.status === "Waiting" && (
                <button
                  type="button"
                  className="button button-small button-primary"
                  onClick={() => handleStatusTransition(appointment.id, "Completed")}
                >
                  <CheckCircle2 size={14} /> Complete
                </button>
              )}
              {appointment.status !== "Completed" && appointment.status !== "Cancelled" && (
                <>
                  <button
                    type="button"
                    className="button button-small button-secondary"
                    onClick={() => setReschedulingAppt(appointment)}
                  >
                    <CalendarClock size={14} /> Reschedule
                  </button>
                  <button
                    type="button"
                    className="button button-small button-secondary"
                    onClick={() => handleStatusTransition(appointment.id, "No Show")}
                    title="Mark No Show"
                  >
                    <XCircle size={14} /> No show
                  </button>
                </>
              )}
              <button
                type="button"
                className="button button-small button-secondary"
                style={{ color: "#b91c1c", borderColor: "#fecaca" }}
                disabled={
                  deletingDbId === appointment.dbId ||
                  appointment.status === "Completed"
                }
                title={
                  appointment.status === "Completed"
                    ? "Completed appointments cannot be deleted"
                    : `Delete ${appointment.id}`
                }
                onClick={() => handleDeleteAppointment(appointment)}
              >
                <Trash2 size={14} />{" "}
                {deletingDbId === appointment.dbId ? "Deleting..." : "Delete"}
              </button>
            </div>
          </div>
        ))}
      </div>

      <button
        type="button"
        className="button button-primary"
        style={{ marginTop: "1rem" }}
        onClick={() => setShowForm(true)}
      >
        <Plus size={17} /> Add appointment
      </button>

      {showForm && (
        <Modal title="Create appointment" onClose={() => setShowForm(false)}>
          <form className="form-stack" onSubmit={handleAdd}>
            {patients.length > 0 && (
              <label>
                Select existing patient
                <select
                  value={selectedPatientId}
                  onChange={(e) => setSelectedPatientId(e.target.value)}
                >
                  <option value="">-- Or enter new walk-in patient below --</option>
                  {patients.map((p) => (
                    <option key={p.dbId} value={p.dbId}>
                      {p.name} ({p.id} · {p.mobile})
                    </option>
                  ))}
                </select>
              </label>
            )}

            {!selectedPatientId && (
              <label>
                New / Walk-in Patient Name *
                <input
                  value={customPatientName}
                  onChange={(e) => setCustomPatientName(e.target.value)}
                  placeholder="Enter patient full name"
                  required={!selectedPatientId}
                />
              </label>
            )}

            {doctors.length > 0 && (
              <label>
                Doctor
                <select name="doctorId" defaultValue={doctors[0]?.id}>
                  {doctors.map((doc) => (
                    <option key={doc.id} value={doc.id}>
                      {doc.name} ({doc.specialization})
                    </option>
                  ))}
                </select>
              </label>
            )}

            <div className="form-grid">
              <label>
                Date
                <input type="date" name="date" defaultValue={currentDateIso} required />
              </label>
              <label>
                Time
                <select name="time" defaultValue="10:30 AM">
                  {TIME_SLOTS.map((slot) => (
                    <option key={slot} value={slot}>
                      {slot}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="form-grid">
              <label>
                Duration
                <select name="durationMin" defaultValue="30">
                  <option value="15">15 min</option>
                  <option value="30">30 min</option>
                  <option value="45">45 min</option>
                  <option value="60">60 min</option>
                </select>
              </label>
              <label>
                Mode
                <select name="mode" defaultValue="CLINIC">
                  <option value="CLINIC">In-Clinic</option>
                  <option value="VIDEO" disabled>
                    Video Consultation (Disabled — Telemedicine v2)
                  </option>
                </select>
              </label>
            </div>

            <label>
              Reason for visit
              <input name="reason" placeholder="e.g. Migraine follow-up" required />
            </label>
            <label>
              Notes (Optional)
              <input name="notes" placeholder="Room / priority / fasting note" />
            </label>
            <div className="modal-actions">
              <button
                type="button"
                className="button button-secondary"
                onClick={() => setShowForm(false)}
                disabled={saving}
              >
                Cancel
              </button>
              <button className="button button-primary" type="submit" disabled={saving}>
                {saving ? "Scheduling..." : "Schedule & notify"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {reschedulingAppt && (
        <Modal
          title={`Reschedule ${reschedulingAppt.id}`}
          onClose={() => setReschedulingAppt(null)}
        >
          <form className="form-stack" onSubmit={handleRescheduleSubmit}>
            <p style={{ fontSize: "0.875rem", color: "var(--muted)", margin: 0 }}>
              Patient: <strong>{reschedulingAppt.patient}</strong> · {reschedulingAppt.doctor}
            </p>
            <div className="form-grid">
              <label>
                New Date
                <input
                  type="date"
                  name="date"
                  defaultValue={reschedulingAppt.dateIso}
                  required
                />
              </label>
              <label>
                New Time
                <select name="time" defaultValue={reschedulingAppt.time}>
                  {TIME_SLOTS.map((slot) => (
                    <option key={slot} value={slot}>
                      {slot}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="modal-actions">
              <button
                type="button"
                className="button button-secondary"
                onClick={() => setReschedulingAppt(null)}
                disabled={saving}
              >
                Cancel
              </button>
              <button type="submit" className="button button-primary" disabled={saving}>
                {saving ? "Saving..." : "Confirm New Slot"}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
