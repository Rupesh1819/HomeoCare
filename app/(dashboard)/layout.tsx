import { ReactNode } from "react";
import { getClinicSettings } from "@/app/actions/settings";
import { getNotifications } from "@/app/actions/notifications";
import { requirePageRole, ALL_STAFF_ROLES } from "@/lib/auth";
import DashboardClientLayout from "./DashboardClientLayout";

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const user = await requirePageRole(ALL_STAFF_ROLES, "/login");
  const [settings, initialNotifications] = await Promise.all([
    getClinicSettings(),
    getNotifications(),
  ]);

  const serializedNotifications = initialNotifications.map((n) => ({
    id: n.id,
    title: n.title,
    message: n.message,
    type: n.type,
    read: n.read,
    createdAt: n.createdAt.toISOString(),
  }));

  return (
    <DashboardClientLayout
      settings={settings}
      userProfile={{
        firstName: user.firstName,
        lastName: user.lastName,
        role: user.role,
      }}
      initialNotifications={serializedNotifications}
    >
      {children}
    </DashboardClientLayout>
  );
}
