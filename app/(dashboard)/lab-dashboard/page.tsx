import { requirePageRole } from "@/lib/auth";
import { LabDashboardClient } from "./LabDashboardClient";

export default async function LabDashboardPage() {
  await requirePageRole([
    "SUPER_ADMIN",
    "CLINIC_ADMIN",
    "DOCTOR",
    "LAB_TECHNICIAN",
  ]);

  return <LabDashboardClient />;
}
