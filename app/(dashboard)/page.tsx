import {
  BriefcaseMedical,
  CalendarDays,
  FlaskConical,
  History,
  PackageSearch,
  UserRoundPlus,
  UsersRound,
} from "lucide-react";
import Link from "next/link";
import { getPatients, getPatientCount } from "@/app/actions/patients";
import { getAppointments, getTodayAppointmentCount } from "@/app/actions/appointments";
import { getActiveTreatmentCount } from "@/app/actions/treatments";
import { getFollowUpCounts } from "@/app/actions/follow-ups";
import { getAnalyticsData } from "@/app/actions/analytics";
import { getLabOrders } from "@/app/actions/lab";
import { getInventoryStats, getDispenseQueue } from "@/app/actions/inventory";
import { MetricCard } from "@/components/ui/MetricCard";
import { DashboardCharts } from "@/components/dashboard/DashboardCharts";
import { Panel } from "@/components/ui/Panel";
import { ALL_STAFF_ROLES, requirePageRole } from "@/lib/auth";

export default async function DashboardPage() {
  const user = await requirePageRole(ALL_STAFF_ROLES, "/login");

  if (user.role === "LAB_TECHNICIAN") {
    const [orders, patientCount, appointmentCount] = await Promise.all([
      getLabOrders(),
      getPatientCount(),
      getTodayAppointmentCount(),
    ]);
    const pendingOrders = orders.filter((o) => o.status === "PENDING");
    const inProgressOrders = orders.filter((o) => o.status === "IN_PROGRESS");
    const completedOrders = orders.filter((o) => o.status === "COMPLETED");

    return (
      <div className="page-stack">
        <div className="welcome-row">
          <div>
            <span className="kicker">LAB WORKSPACE</span>
            <h2>Welcome back, {user.firstName}.</h2>
            <p>
              {pendingOrders.length} pending diagnostic order
              {pendingOrders.length === 1 ? "" : "s"} and {inProgressOrders.length} in progress.
            </p>
          </div>
          <div className="quick-actions">
            <Link className="button button-primary" href="/lab-dashboard">
              <FlaskConical size={17} /> Open Lab Dashboard
            </Link>
          </div>
        </div>

        <div className="metric-grid">
          <MetricCard icon={FlaskConical} label="Pending Lab Orders" value={String(pendingOrders.length)} note="Awaiting sample" tone="amber" />
          <MetricCard icon={History} label="In Progress" value={String(inProgressOrders.length)} note="Processing" tone="blue" />
          <MetricCard icon={BriefcaseMedical} label="Completed Reports" value={String(completedOrders.length)} note="All time" tone="green" />
          <MetricCard icon={UsersRound} label="Registered Patients" value={patientCount.toLocaleString("en-IN")} note={`${appointmentCount} appts today`} tone="violet" />
        </div>

        <Panel>
          <div className="panel-heading">
            <div>
              <span className="panel-kicker">RECENT LAB ORDERS</span>
              <h3>Diagnostic Queue</h3>
            </div>
            <Link className="text-button" href="/lab-dashboard">
              View full queue
            </Link>
          </div>
          {orders.length === 0 ? (
            <p style={{ color: "var(--muted)" }}>No lab orders recorded yet.</p>
          ) : (
            <div className="data-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Patient</th>
                    <th>Test</th>
                    <th>Doctor</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {orders.slice(0, 6).map((o) => (
                    <tr key={o.id}>
                      <td><strong>{o.patientName}</strong></td>
                      <td>{o.testName}</td>
                      <td>{o.doctorName}</td>
                      <td><span className="badge badge-neutral">{o.status}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>
    );
  }

  if (user.role === "PHARMACIST") {
    const [invStats, dispenseQueue] = await Promise.all([
      getInventoryStats(),
      getDispenseQueue(),
    ]);
    const pendingRx = dispenseQueue.filter((r) => !r.dispensed);

    return (
      <div className="page-stack">
        <div className="welcome-row">
          <div>
            <span className="kicker">PHARMACY WORKSPACE</span>
            <h2>Welcome back, {user.firstName}.</h2>
            <p>
              {pendingRx.length} prescription{pendingRx.length === 1 ? "" : "s"} pending dispense and {invStats.lowStock} low-stock alert{invStats.lowStock === 1 ? "" : "s"}.
            </p>
          </div>
          <div className="quick-actions">
            <Link className="button button-primary" href="/inventory">
              <PackageSearch size={17} /> Open Pharmacy &amp; Inventory
            </Link>
          </div>
        </div>

        <div className="metric-grid">
          <MetricCard icon={PackageSearch} label="Pending Dispense" value={String(pendingRx.length)} note="Prescriptions ready" tone="amber" />
          <MetricCard icon={BriefcaseMedical} label="Total Batches" value={String(invStats.totalMedicines)} note={`${invStats.totalUnits} units`} tone="blue" />
          <MetricCard icon={History} label="Low Stock" value={String(invStats.lowStock)} note="Reorder recommended" tone="red" />
          <MetricCard icon={CalendarDays} label="Expiring Soon" value={String(invStats.expiringSoon)} note="Within 90 days" tone="violet" />
        </div>

        <Panel>
          <div className="panel-heading">
            <div>
              <span className="panel-kicker">DISPENSE QUEUE</span>
              <h3>Recent Prescriptions</h3>
            </div>
            <Link className="text-button" href="/inventory">
              Manage dispensing
            </Link>
          </div>
          {dispenseQueue.length === 0 ? (
            <p style={{ color: "var(--muted)" }}>No prescriptions in queue yet.</p>
          ) : (
            <div className="data-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Rx No</th>
                    <th>Patient</th>
                    <th>Doctor</th>
                    <th>Items</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {dispenseQueue.slice(0, 6).map((rx) => (
                    <tr key={rx.id}>
                      <td><strong>{rx.prescriptionNo}</strong></td>
                      <td>{rx.patientName}</td>
                      <td>{rx.doctorName}</td>
                      <td>{rx.items.length} medicine(s)</td>
                      <td>
                        <span className={`badge ${rx.dispensed ? "badge-success" : "badge-amber"}`}>
                          {rx.dispensed ? "Dispensed" : "Pending"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>
    );
  }

  const [
    patients,
    appointments,
    patientCount,
    appointmentCount,
    treatmentCount,
    followUpCounts,
    analytics,
  ] = await Promise.all([
    getPatients(),
    getAppointments(),
    getPatientCount(),
    getTodayAppointmentCount(),
    getActiveTreatmentCount(),
    getFollowUpCounts(),
    getAnalyticsData("monthly"),
  ]);

  const recentPatients = patients.slice(0, 4);

  return (
    <div className="page-stack">
      <div className="welcome-row">
        <div>
          <span className="kicker">WELCOME BACK</span>
          <h2>Your clinic is running smoothly today.</h2>
          <p>
            {appointmentCount} appointment{appointmentCount !== 1 ? "s" : ""} scheduled,
            with {followUpCounts.overdue + followUpCounts.dueToday} follow-up{followUpCounts.overdue + followUpCounts.dueToday !== 1 ? "s" : ""} needing attention.
          </p>
        </div>
        <div className="quick-actions">
          <Link className="button button-secondary" href="/appointments">
            <CalendarDays size={17} /> New appointment
          </Link>
          <Link className="button button-primary" href="/patients">
            <UserRoundPlus size={17} /> Register patient
          </Link>
        </div>
      </div>

      <div className="metric-grid">
        <MetricCard
          icon={UsersRound}
          label="Total patients"
          value={patientCount.toLocaleString("en-IN")}
          note="All time"
          tone="blue"
        />
        <MetricCard
          icon={CalendarDays}
          label="Today's appointments"
          value={String(appointmentCount)}
          note={`${appointments.length} loaded`}
          tone="violet"
        />
        <MetricCard
          icon={BriefcaseMedical}
          label="Active treatments"
          value={String(treatmentCount)}
          note="Last 30 days"
          tone="green"
        />
        <MetricCard
          icon={History}
          label="Follow-ups due"
          value={String(followUpCounts.overdue + followUpCounts.dueToday)}
          note={`${followUpCounts.overdue} overdue`}
          tone="red"
        />
      </div>

      <DashboardCharts
        appointments={appointments}
        recentPatients={recentPatients}
        totalPatients={patientCount}
        patientGrowth={analytics.patientGrowth}
        chartData={analytics.revenueData}
        diseaseData={analytics.diseaseData}
      />
    </div>
  );
}
