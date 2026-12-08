"use client";

import { useEffect, type ReactNode } from "react";
import { Check } from "lucide-react";
import { useAppStore } from "@/lib/store";
import { Sidebar } from "@/components/layout/Sidebar";
import { Topbar } from "@/components/layout/Topbar";
import { BottomNav } from "@/components/layout/BottomNav";
import { AddPatientDrawer } from "@/components/patients/AddPatientDrawer";
import { usePathname } from "next/navigation";
import { logout } from "@/app/actions/auth";

const getTodayEyebrow = () =>
  new Date().toLocaleDateString("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

const pageMeta: Record<string, { title: string; eyebrow: string }> = {
  "/": { title: "Practice Health", eyebrow: "" },
  "/patients": { title: "Patient Management", eyebrow: "Clinical records" },
  "/appointments": {
    title: "Appointment Center",
    eyebrow: "Schedule and availability",
  },
  "/treatments": {
    title: "Treatment Management",
    eyebrow: "Consultation records",
  },
  "/prescriptions": {
    title: "Prescription Studio",
    eyebrow: "Clinical documentation",
  },
  "/lab-dashboard": {
    title: "Lab Dashboard",
    eyebrow: "Diagnostic work queue",
  },
  "/lab-master": {
    title: "Lab Test Master",
    eyebrow: "Diagnostic catalog",
  },
  "/reports": { title: "Medical Reports", eyebrow: "Secure document center" },
  "/billing": { title: "Billing & Revenue", eyebrow: "Invoices and payments" },
  "/inventory": {
    title: "Medicine Inventory",
    eyebrow: "Stock and expiry tracking",
  },
  "/analytics": {
    title: "Clinic Analytics",
    eyebrow: "Performance intelligence",
  },
  "/follow-ups": {
    title: "Follow-Up Center",
    eyebrow: "Continuity of care",
  },
  "/whatsapp": {
    title: "WhatsApp Center",
    eyebrow: "Patient communication",
  },
  "/staff": { title: "Staff Management", eyebrow: "Roles and access" },
  "/audit": { title: "Audit Log", eyebrow: "Compliance & activity" },
  "/settings": { title: "Clinic Settings", eyebrow: "Configuration" },
};

export default function DashboardClientLayout({
  children,
  settings,
  userProfile,
  initialNotifications,
}: {
  children: ReactNode;
  settings: any;
  userProfile?: { firstName: string; lastName: string; role: string };
  initialNotifications?: any[];
}) {
  const pathname = usePathname();
  const {
    sidebarOpen,
    setSidebarOpen,
    addingPatient,
    toast,
    clearToast,
  } = useAppStore();

  useEffect(() => {
    if (!toast) return;
    const timeout = window.setTimeout(() => clearToast(), 3200);
    return () => window.clearTimeout(timeout);
  }, [toast, clearToast]);

  const meta =
    pathname === "/"
      ? { title: "Practice Health", eyebrow: getTodayEyebrow() }
      : pageMeta[pathname] || { title: "Bhagwati Clinic", eyebrow: "" };

  return (
    <div className="app-shell">
      <Sidebar
        open={sidebarOpen}
        settings={settings}
        initialRole={userProfile?.role}
        onClose={() => setSidebarOpen(false)}
        onLogout={async () => {
          try {
            await logout();
          } finally {
            window.location.href = "/login";
          }
        }}
      />

      <main className="main-shell">
        <Topbar
          title={meta.title}
          eyebrow={meta.eyebrow}
          initialProfile={userProfile}
          initialNotifications={initialNotifications}
        />

        <div className="content-shell">{children}</div>
      </main>

      <BottomNav />

      {addingPatient && <AddPatientDrawer />}

      {toast && (
        <div className="toast" role="status">
          <span className="toast-icon">
            <Check size={16} />
          </span>
          {toast}
        </div>
      )}
    </div>
  );
}
