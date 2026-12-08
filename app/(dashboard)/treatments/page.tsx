import { History } from "lucide-react";
import { getTreatments, getDefaultConsultationFee } from "@/app/actions/treatments";
import { getPatients } from "@/app/actions/patients";
import { getLabTests } from "@/app/actions/lab";
import { PageHeader } from "@/components/ui/PageHeader";
import { TreatmentForm } from "@/components/treatments/TreatmentForm";
import { requirePageRole } from "@/lib/auth";
import Link from "next/link";

export default async function TreatmentsPage({
  searchParams,
}: {
  searchParams: Promise<{ patientId?: string; appointmentId?: string }>;
}) {
  await requirePageRole(["SUPER_ADMIN", "CLINIC_ADMIN", "DOCTOR", "RECEPTIONIST"]);

  const resolvedParams = await searchParams;
  const [history, patients, labTests, defaultConsultationFee] = await Promise.all([
    getTreatments(),
    getPatients(),
    getLabTests(),
    getDefaultConsultationFee(),
  ]);

  const patientOptions = patients.map((p) => ({
    dbId: p.dbId,
    name: p.name,
    id: p.id,
    condition: p.condition,
    allergyHistory: p.allergyHistory,
    chiefComplaint: p.chiefComplaint,
    mobile: p.mobile,
    lastVisit: p.lastVisit,
  }));

  return (
    <div className="page-stack">
      <PageHeader
        title="Consultation &amp; Prescription"
        description="Single-entry consultation: save clinical notes, multiple medicines, lab orders, follow-up, and billing invoice in one step."
        action={
          <Link className="button button-secondary" href="#treatment-history">
            <History size={17} /> Consultation history
          </Link>
        }
      />
      <TreatmentForm
        history={history}
        patients={patientOptions}
        initialLabTests={labTests.filter((t) => t.active)}
        defaultConsultationFee={defaultConsultationFee}
        initialPatientId={resolvedParams?.patientId}
        initialAppointmentId={resolvedParams?.appointmentId}
      />
    </div>
  );
}
