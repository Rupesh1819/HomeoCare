import { getPatients } from "@/app/actions/patients";
import { getPrescriptions } from "@/app/actions/prescriptions";
import { getClinicSettings } from "@/app/actions/settings";
import { getLabTests } from "@/app/actions/lab";
import { getDefaultConsultationFee } from "@/app/actions/treatments";
import { PrescriptionEditor } from "./PrescriptionEditor";
import { requirePageRole } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

export default async function PrescriptionsPage() {
  const currentUser = await requirePageRole([
    "SUPER_ADMIN",
    "CLINIC_ADMIN",
    "DOCTOR",
    "RECEPTIONIST",
    "PHARMACIST",
  ]);

  const [patients, prescriptions, clinicSettings, labTests, defaultConsultationFee, doctorRecord] =
    await Promise.all([
      getPatients(),
      getPrescriptions(),
      getClinicSettings(),
      getLabTests(),
      getDefaultConsultationFee(),
      prisma.doctor.findUnique({ where: { userId: currentUser.id } }),
    ]);

  const currentDoctor = {
    name:
      currentUser.role === "DOCTOR" || Boolean(doctorRecord)
        ? `Dr. ${currentUser.firstName} ${currentUser.lastName}`
        : `${currentUser.firstName} ${currentUser.lastName}`,
    qualification: doctorRecord?.qualification || "",
    registrationNo: doctorRecord?.registrationNo || "",
  };

  return (
    <PrescriptionEditor
      patients={patients}
      prescriptions={prescriptions}
      clinicSettings={clinicSettings}
      currentDoctor={currentDoctor}
      initialLabTests={labTests.filter((t) => t.active)}
      defaultConsultationFee={defaultConsultationFee}
      canDelete={hasPermission(currentUser.role, "prescription:delete")}
    />
  );
}
