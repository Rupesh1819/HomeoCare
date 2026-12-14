"use server";

import { Prisma } from "@prisma/client";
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

  const invBucketSql = buckets.map(
    (b, idx) =>
      Prisma.sql`COALESCE(SUM("total") FILTER (WHERE "createdAt" >= ${b.start} AND "createdAt" <= ${b.end}), 0)::float8 AS ${Prisma.raw(`"b${idx}"`)}`
  );
  const ptBucketSql = buckets.map(
    (b, idx) =>
      Prisma.sql`COUNT(*) FILTER (WHERE "createdAt" >= ${b.start} AND "createdAt" <= ${b.end})::int AS ${Prisma.raw(`"b${idx}"`)}`
  );

  const [
    invoiceAggRows,
    patientAggRows,
    allTimeInvoicesSum,
    appointmentGroups,
    followUpGroups,
    patientsWithDisease,
    doctors,
    doctorApptGroups,
  ] = await Promise.all([
    prisma.$queryRaw<Record<string, number>[]>`
      SELECT
        COALESCE(SUM("total") FILTER (WHERE "createdAt" >= ${startOfThisMonth}), 0)::float8 AS "thisMonth",
        COALESCE(SUM("total") FILTER (WHERE "createdAt" >= ${startOfLastMonth} AND "createdAt" < ${startOfThisMonth}), 0)::float8 AS "lastMonth",
        ${Prisma.join(invBucketSql)}
      FROM "Invoice"
      WHERE "createdAt" >= ${rangeStart} AND "createdAt" <= ${rangeEnd} AND "status" <> 'REFUNDED'
    `,
    prisma.$queryRaw<Record<string, number>[]>`
      SELECT
        COUNT(*) FILTER (WHERE "createdAt" >= ${startOfThisMonth})::int AS "thisMonth",
        COUNT(*) FILTER (WHERE "createdAt" >= ${startOfLastMonth} AND "createdAt" < ${startOfThisMonth})::int AS "lastMonth",
        ${Prisma.join(ptBucketSql)}
      FROM "Patient"
      WHERE "createdAt" >= ${rangeStart} AND "createdAt" <= ${rangeEnd} AND "isArchived" = false
    `,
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
          select: { id: true },
        },
      },
    }),
    prisma.appointment.groupBy({
      by: ["doctorId", "status"],
      _count: { _all: true },
    }),
  ]);

  const invAgg = invoiceAggRows[0] || {};
  const ptAgg = patientAggRows[0] || {};

  const thisMonthPatients = Number(ptAgg.thisMonth || 0);
  const lastMonthPatients = Number(ptAgg.lastMonth || 0);

  let patientGrowth = 0;
  if (lastMonthPatients > 0) {
    patientGrowth = Math.round(((thisMonthPatients - lastMonthPatients) / lastMonthPatients) * 100);
  } else if (thisMonthPatients > 0) {
    patientGrowth = 100;
  }

  const thisMonthRevenue = Number(invAgg.thisMonth || 0);
  const lastMonthRevenue = Number(invAgg.lastMonth || 0);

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

  const revenueData = buckets.map((b, idx) => ({
    name: b.name,
    revenue: Number(invAgg[`b${idx}`] || 0),
    patients: Number(ptAgg[`b${idx}`] || 0),
  }));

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

  const doctorApptMap = new Map<string, { total: number; completed: number }>();
  for (const g of doctorApptGroups) {
    const entry = doctorApptMap.get(g.doctorId) || { total: 0, completed: 0 };
    entry.total += g._count._all;
    if (g.status === "COMPLETED") entry.completed += g._count._all;
    doctorApptMap.set(g.doctorId, entry);
  }

  const doctorPerformance = doctors.map((doc) => {
    const stats = doc.doctor?.id ? doctorApptMap.get(doc.doctor.id) : undefined;
    const totalAppts = stats?.total || 0;
    const completedCount = stats?.completed || 0;
    const rate =
      totalAppts > 0 ? `${Math.round((completedCount / totalAppts) * 100)}%` : "—";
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
