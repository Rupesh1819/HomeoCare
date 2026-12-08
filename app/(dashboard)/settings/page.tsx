import {
  getClinicSettings,
  getAdminProfile,
  getBranches,
  getIntegrationStatus,
  getUserNotificationPreferences,
} from "@/app/actions/settings";
import { getBackups } from "@/app/actions/backup";
import { getAuditLogs } from "@/app/actions/audit";
import { getMfaStatus } from "@/app/actions/auth";
import { SettingsClient } from "./SettingsClient";
import { requirePageRole } from "@/lib/auth";

export default async function SettingsPage() {
  const user = await requirePageRole([
    "SUPER_ADMIN",
    "CLINIC_ADMIN",
    "DOCTOR",
    "RECEPTIONIST",
    "ACCOUNTANT",
  ]);

  const isAdmin = user.role === "SUPER_ADMIN" || user.role === "CLINIC_ADMIN";

  const [settings, profile, branches, integrations, backups, auditLogs, notifData, mfaStatus] =
    await Promise.all([
      getClinicSettings(),
      getAdminProfile(),
      getBranches(),
      getIntegrationStatus(),
      isAdmin ? getBackups() : Promise.resolve([]),
      isAdmin ? getAuditLogs() : Promise.resolve([]),
      getUserNotificationPreferences(),
      getMfaStatus(),
    ]);

  return (
    <SettingsClient
      initialSettings={settings}
      initialProfile={profile}
      initialBranches={branches}
      integrations={integrations}
      initialBackups={backups}
      recentAuditLogs={auditLogs.slice(0, 12)}
      initialNotifPrefs={notifData.prefs}
      complianceMigrationPending={notifData.migrationRequired}
      initialMfaStatus={mfaStatus}
    />
  );
}
