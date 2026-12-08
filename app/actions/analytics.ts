"use server";

import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/permissions";

export type AnalyticsPeriod = "daily" | "weekly" | "monthly" | "yearly";

export async function getAnalyticsData(period: AnalyticsPeriod = "monthly") {
  await requirePermission("analytics:read");

  const now = new Date();
  const startOfThisMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const startOfLastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);

  type Bucket = { name: string; start: Date; end: Date };
  const buckets: Bucket[] = [];

  if (period === "daily") {
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      buckets.push({
        name: d.toLocaleDateString("en-IN", { weekday: "short" }),
        start: new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0),
        end: new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999),
      });
    }
  } else if (period === "weekly") {
    for (let i = 5; i >= 0; i--) {
      const end = new Date(now);
      end.setDate(now.getDate() - i * 7);
      end.setHours(23, 59, 59, 999);
      const start = new Date(end);
      start.setDate(end.getDate() - 6);
      start.setHours(0, 0, 0, 0);
      buckets.push({
        name: start.toLocaleDateString("en-IN", { day: "2-digit", month: "short" }),
        start,
        end,
      });
    }
  } else if (period === "yearly") {
    for (let i = 3; i >= 0; i--) {
      const yr = now.getFullYear() - i;
      buckets.push({
        name: String(yr),
        start: new Date(yr, 0, 1, 0, 0, 0),
        end: new Date(yr, 11, 31, 23, 59, 59, 999),
      });
    }
  } else {
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      buckets.push({
        name: d.toLocaleDateString("en-IN", { month: "short" }),
        start: new Date(d.getFullYear(), d.getMonth(), 1, 0, 0, 0),
        end: new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59, 999),
      });
    }
  }

  const rangeStart = buckets[0].start < startOfLastMonth ? buckets[0].start : startOfLastMonth;
  const rangeEnd = buckets[buckets.length - 1].end;

  const [
    allInvoicesInRange,
    allPatientsInRange,
    allTimeInvoicesSum,
    appointmentGroups,
    followUpGroups,
    patientsWithDisease,
    doctors,
  ] = await Promise.all([
    prisma.invoice.findMany({
      where: {
        createdAt: { gte: rangeStart, lte: rangeEnd },
        status: { not: "REFUNDED" },
      },
      select: { total: true, createdAt: true },
    }),
    prisma.patient.findMany({
      where: { createdAt: { gte: rangeStart, lte: rangeEnd }, isArchived: false },
      select: { createdAt: true },
    }),
    prisma.invoice.aggregate({
      where: { status: { not: "REFUNDED" } },
      _sum: { total: true },
    }),
    prisma.appointment.groupBy({
      by: ["status"],
      _count: { _all: true },
    }),
    prisma.followUp.groupBy({
      by: ["status"],
      _count: { _all: true },
    }),
    prisma.patient.groupBy({
      by: ["disease"],
      _count: { _all: true },
      where: { disease: { not: null }, isArchived: false },
    }),
    prisma.user.findMany({
      where: { role: "DOCTOR", isActive: true },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        _count: { select: { treatments: true, prescriptions: true } },
        doctor: {
          select: {
            id: true,
            appointments: { select: { status: true } },
          },
        },
      },
    }),
  ]);

  let thisMonthPatients = 0;
  let lastMonthPatients = 0;
  for (const pt of allPatientsInRange) {
    if (pt.createdAt >= startOfThisMonth) thisMonthPatients += 1;
    else if (pt.createdAt >= startOfLastMonth && pt.createdAt < startOfThisMonth) lastMonthPatients += 1;
  }

  let patientGrowth = 0;
  if (lastMonthPatients > 0) {
    patientGrowth = Math.round(((thisMonthPatients - lastMonthPatients) / lastMonthPatients) * 100);
  } else if (thisMonthPatients > 0) {
    patientGrowth = 100;
  }

  let thisMonthRevenue = 0;
  let lastMonthRevenue = 0;
  for (const inv of allInvoicesInRange) {
    const val = Number(inv.total || 0);
    if (inv.createdAt >= startOfThisMonth) thisMonthRevenue += val;
    else if (inv.createdAt >= startOfLastMonth && inv.createdAt < startOfThisMonth) lastMonthRevenue += val;
  }

  let revenueGrowth = 0;
  if (lastMonthRevenue > 0) {
    revenueGrowth = Math.round(((thisMonthRevenue - lastMonthRevenue) / lastMonthRevenue) * 100);
  } else if (thisMonthRevenue > 0) {
    revenueGrowth = 100;
  }

  const totalRevenue = Number(allTimeInvoicesSum._sum.total || 0);

  const apptCounts = new Map<string, number>();
  let totalAppointments = 0;
  for (const g of appointmentGroups) {
    apptCounts.set(g.status, g._count._all);
    totalAppointments += g._count._all;
  }
  const completedAppointments = apptCounts.get("COMPLETED") || 0;
  const apptsCancelled = apptCounts.get("CANCELLED") || 0;
  const apptsNoShow = apptCounts.get("NO_SHOW") || 0;
  const apptsScheduled =
    (apptCounts.get("SCHEDULED") || 0) +
    (apptCounts.get("CONFIRMED") || 0) +
    (apptCounts.get("WAITING") || 0);

  let completedFollowUps = 0;
  let totalFollowUps = 0;
  for (const g of followUpGroups) {
    totalFollowUps += g._count._all;
    if (g.status === "COMPLETED") completedFollowUps += g._count._all;
  }

  const appointmentRate =
    totalAppointments > 0 ? ((completedAppointments / totalAppointments) * 100).toFixed(1) : "0.0";
  const followUpSuccess =
    totalFollowUps > 0 ? ((completedFollowUps / totalFollowUps) * 100).toFixed(1) : "0.0";

  const revenueData = buckets.map((b) => {
    const bStart = b.start.getTime();
    const bEnd = b.end.getTime();
    let rev = 0;
    let pts = 0;
    for (const inv of allInvoicesInRange) {
      const t = inv.createdAt.getTime();
      if (t >= bStart && t <= bEnd) rev += Number(inv.total || 0);
    }
    for (const pt of allPatientsInRange) {
      const t = pt.createdAt.getTime();
      if (t >= bStart && t <= bEnd) pts += 1;
    }
    return { name: b.name, revenue: rev, patients: pts };
  });

  const totalPatientsWithDisease = patientsWithDisease.reduce(
    (acc, curr) => acc + curr._count._all,
    0
  );
  const rawDiseaseData = patientsWithDisease
    .map((p) => ({
      name: p.disease || "Unknown",
      value:
        totalPatientsWithDisease > 0
          ? Math.round((p._count._all / totalPatientsWithDisease) * 100)
          : 0,
    }))
    .sort((a, b) => b.value - a.value);

  const colors = ["#0066ff", "#10b981", "#8b5cf6", "#f59e0b", "#cbd5e1"];
  const diseaseData = rawDiseaseData.slice(0, 4).map((d, index) => ({
    ...d,
    color: colors[index] || "#cbd5e1",
  }));

  if (rawDiseaseData.length > 4) {
    const otherVal = rawDiseaseData.slice(4).reduce((acc, curr) => acc + curr.value, 0);
    if (otherVal > 0) {
      diseaseData.push({ name: "Other", value: otherVal, color: "#cbd5e1" });
    }
  }

  const doctorPerformance = doctors.map((doc) => {
    const appts = doc.doctor?.appointments || [];
    const completedCount = appts.filter((a) => a.status === "COMPLETED").length;
    const rate =
      appts.length > 0 ? `${Math.round((completedCount / appts.length) * 100)}%` : "—";
    const totalCases = doc._count.treatments + doc._count.prescriptions;

    return {
      name: `Dr. ${doc.firstName} ${doc.lastName || ""}`.trim(),
      score: rate,
      cases: `${totalCases} case${totalCases === 1 ? "" : "s"}`,
    };
  });

  const statusBreakdown =
    totalAppointments > 0
      ? [
          {
            name: "Completed",
            value: `${Math.round((completedAppointments / totalAppointments) * 100)}%`,
            tone: "green",
          },
          {
            name: "Cancelled",
            value: `${Math.round((apptsCancelled / totalAppointments) * 100)}%`,
            tone: "red",
          },
          {
            name: "No show",
            value: `${Math.round((apptsNoShow / totalAppointments) * 100)}%`,
            tone: "amber",
          },
          {
            name: "Active / Scheduled",
            value: `${Math.round((apptsScheduled / totalAppointments) * 100)}%`,
            tone: "blue",
          },
        ]
      : [
          { name: "Completed", value: "0%", tone: "green" },
          { name: "Cancelled", value: "0%", tone: "red" },
          { name: "No show", value: "0%", tone: "amber" },
          { name: "Active / Scheduled", value: "0%", tone: "blue" },
        ];

  return {
    patientGrowth: `${patientGrowth >= 0 ? "+" : ""}${patientGrowth}%`,
    revenueGrowth: `${revenueGrowth >= 0 ? "+" : ""}${revenueGrowth}%`,
    totalRevenue: totalRevenue.toLocaleString("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 0,
    }),
    appointmentRate: `${appointmentRate}%`,
    completedAppointments,
    followUpSuccess: `${followUpSuccess}%`,
    revenueData,
    diseaseData,
    doctorPerformance,
    statusBreakdown,
  };
}
