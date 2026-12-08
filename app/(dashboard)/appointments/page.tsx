import { Sparkles } from "lucide-react";
import {
  getAppointments,
  getDoctorsForScheduling,
  getAppointmentInsights,
} from "@/app/actions/appointments";
import { getPatients } from "@/app/actions/patients";
import { PageHeader } from "@/components/ui/PageHeader";
import { Panel } from "@/components/ui/Panel";
import { AppointmentSchedule } from "@/components/appointments/AppointmentSchedule";
import { requirePageRole } from "@/lib/auth";

export default async function AppointmentsPage() {
  await requirePageRole(["SUPER_ADMIN", "CLINIC_ADMIN", "DOCTOR", "RECEPTIONIST"]);

  const todayIso = new Date().toISOString().split("T")[0];
  const [appointments, doctors, patients, insights] = await Promise.all([
    getAppointments({ dateIso: todayIso, view: "day" }),
    getDoctorsForScheduling(),
    getPatients(),
    getAppointmentInsights(),
  ]);

  const today = new Date();
  const dayName = today.toLocaleDateString("en-IN", { weekday: "long" });
  const dateStr = today.toLocaleDateString("en-IN", { day: "numeric", month: "long" });

  return (
    <div className="page-stack">
      <PageHeader
        title="Clinical schedule &amp; OPD queue"
        description="Coordinate doctors, waiting tokens, date navigation, and patient arrival status from one live view."
      />
      <div className="schedule-grid">
        <Panel className="calendar-panel">
          <div className="panel-heading">
            <div>
              <span className="panel-kicker">
                {dayName.toUpperCase()}, {dateStr.toUpperCase()}
              </span>
              <h3>Schedule &amp; live queue</h3>
            </div>
            <span className="count-pill">{appointments.length} today</span>
          </div>
          <AppointmentSchedule
            appointments={appointments}
            doctors={doctors}
            patients={patients.map((p) => ({
              dbId: p.dbId,
              id: p.id,
              name: p.name,
              mobile: p.mobile,
            }))}
            initialDateIso={todayIso}
          />
        </Panel>
        <aside className="page-stack">
          <Panel className="insight-card">
            <span className="card-icon">
              <Sparkles size={20} />
            </span>
            <span className="panel-kicker">LIVE OPD QUEUE</span>
            <h3>
              {insights.waiting} patient{insights.waiting === 1 ? "" : "s"} waiting
            </h3>
            <p>
              {insights.upcomingCount} upcoming confirmed/scheduled visit
              {insights.upcomingCount === 1 ? "" : "s"} across the clinic.
            </p>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px", marginTop: "8px", fontSize: "0.82rem" }}>
              <div>
                <small style={{ color: "var(--muted)", display: "block" }}>Completed</small>
                <strong>{insights.completed}</strong>
              </div>
              <div>
                <small style={{ color: "var(--muted)", display: "block" }}>No-Show / Cancelled</small>
                <strong>{insights.noShow + insights.cancelled}</strong>
              </div>
            </div>
          </Panel>
          <Panel className="efficiency-card">
            <div className="progress-ring">
              <strong>{insights.attendanceRate}%</strong>
              <span>attendance</span>
            </div>
            <h3>Schedule efficiency</h3>
            <p>
              Based on {insights.completed} completed vs{" "}
              {insights.completed + insights.cancelled + insights.noShow} concluded
              appointments.
            </p>
          </Panel>
        </aside>
      </div>
    </div>
  );
}
