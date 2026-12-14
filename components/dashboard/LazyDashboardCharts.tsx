"use client";

import dynamic from "next/dynamic";
import type { ComponentProps } from "react";
import type { DashboardCharts as DashboardChartsType } from "./DashboardCharts";

const DynamicDashboardCharts = dynamic(
  () => import("./DashboardCharts").then((mod) => mod.DashboardCharts),
  {
    ssr: false,
    loading: () => (
      <div className="dashboard-grid animate-pulse">
        <div className="panel chart-panel chart-panel-wide" style={{ minHeight: 320 }} />
        <div className="panel chart-panel" style={{ minHeight: 320 }} />
      </div>
    ),
  }
);

export function LazyDashboardCharts(
  props: ComponentProps<typeof DashboardChartsType>
) {
  return <DynamicDashboardCharts {...props} />;
}
