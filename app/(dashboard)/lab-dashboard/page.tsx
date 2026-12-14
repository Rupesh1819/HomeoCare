import { requirePageRole } from "@/lib/auth";
import { getLabOrders } from "@/app/actions/lab";
import { LabDashboardClient } from "./LabDashboardClient";

export default async function LabDashboardPage() {
  const [user, initialOrders] = await Promise.all([
    requirePageRole([
      "SUPER_ADMIN",
      "CLINIC_ADMIN",
      "DOCTOR",
      "LAB_TECHNICIAN",
    ]),
    getLabOrders(),
  ]);

  return <LabDashboardClient userRole={user.role} initialOrders={initialOrders} />;
}
