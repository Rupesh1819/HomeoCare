import { requirePageRole } from "@/lib/auth";
import { LabMasterClient } from "./LabMasterClient";

export default async function LabMasterPage() {
  await requirePageRole([
    "SUPER_ADMIN",
    "CLINIC_ADMIN",
    "DOCTOR",
    "LAB_TECHNICIAN",
  ]);

  return <LabMasterClient />;
}
