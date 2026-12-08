import { getReports } from "@/app/actions/upload";
import { getPatients } from "@/app/actions/patients";
import { ReportsClient } from "./ReportsClient";
import { requirePageRole } from "@/lib/auth";

export default async function ReportsPage() {
  await requirePageRole([
    "SUPER_ADMIN",
    "CLINIC_ADMIN",
    "DOCTOR",
    "RECEPTIONIST",
    "LAB_TECHNICIAN",
  ]);

  const [reports, patients] = await Promise.all([
    getReports(),
    getPatients(),
  ]);

  return <ReportsClient initialReports={reports} patients={patients} />;
}
