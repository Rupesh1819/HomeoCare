import { getPatients } from "@/app/actions/patients";
import { getPrivacyCenterData } from "@/app/actions/privacy";
import { getClinicSettings } from "@/app/actions/settings";
import { requirePageRole } from "@/lib/auth";
import { PrivacyCenterClient } from "./PrivacyCenterClient";

export default async function PrivacyPage() {
  await requirePageRole(["SUPER_ADMIN", "CLINIC_ADMIN", "DOCTOR", "RECEPTIONIST"]);

  const [privacyData, patients, settings] = await Promise.all([
    getPrivacyCenterData(),
    getPatients(),
    getClinicSettings(),
  ]);

  return (
    <PrivacyCenterClient
      initialData={privacyData}
      patients={patients.map((p) => ({
        dbId: p.dbId,
        id: p.id,
        name: p.name,
      }))}
      grievanceOfficer={{
        name: settings.grievanceOfficerName || "PENDING CLINIC INPUT",
        email: settings.grievanceOfficerEmail || "PENDING CLINIC INPUT",
        phone: settings.grievanceOfficerPhone || "PENDING CLINIC INPUT",
      }}
    />
  );
}
