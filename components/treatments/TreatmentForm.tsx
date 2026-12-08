"use client";

import { useRef, useState, type FormEvent } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  Download,
  FileCheck2,
  FlaskConical,
  Plus,
  ReceiptText,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserRound,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAppStore } from "@/lib/store";
import { Panel } from "@/components/ui/Panel";
import { PrescriptionPaper } from "@/components/prescriptions/PrescriptionPaper";
import { createTreatment } from "@/app/actions/treatments";
import { downloadCSV } from "@/lib/csv";
import { recordExportAudit } from "@/app/actions/audit";
import { downloadElementAsPDF, downloadPrescriptionPDF } from "@/lib/pdf";

type TreatmentData = {
  id: string;
  date: string;
  patient: string;
  patientNumber?: string;
  diagnosis: string;
  medicine: string;
  followup: string;
};

type PatientOption = {
  dbId: string;
  name: string;
  id: string;
  condition: string;
  allergyHistory: string;
  chiefComplaint: string;
  mobile: string;
  lastVisit: string;
};

type MedicineRow = {
  medicine: string;
  potency: string;
  dosage: string;
  duration: string;
};

type LabTestOption = {
  id: string;
  name: string;
  category: string;
  price: number;
  active: boolean;
};

type SelectedLabTest = {
  labTestId: string;
  testName: string;
  category: string;
  price: number;
  notes: string;
};

type SavedConsultationResult = Awaited<ReturnType<typeof createTreatment>>;

const EMPTY_MEDICINE_ROW: MedicineRow = {
  medicine: "",
  potency: "30C",
  dosage: "4 pills, TDS",
  duration: "14 days",
};

const POTENCIES = [
  "6C",
  "30C",
  "200C",
  "1M",
  "10M",
  "LM1",
  "LM2",
  "3X",
  "6X",
  "Mother Tincture (Q)",
];

export function TreatmentForm({
  history,
  patients,
  initialLabTests = [],
  defaultConsultationFee = 500,
  initialPatientId = "",
  initialAppointmentId = "",
}: {
  history: TreatmentData[];
  patients: PatientOption[];
  initialLabTests?: LabTestOption[];
  defaultConsultationFee?: number;
  initialPatientId?: string;
  initialAppointmentId?: string;
}) {
  const { notify } = useAppStore();
  const router = useRouter();
  const paperRef = useRef<HTMLElement | null>(null);
  const [selectedPatientDbId, setSelectedPatientDbId] = useState(initialPatientId);
  const [medicines, setMedicines] = useState<MedicineRow[]>([
    { ...EMPTY_MEDICINE_ROW },
  ]);
  const [selectedLabTests, setSelectedLabTests] = useState<SelectedLabTest[]>([]);
  const [chosenLabTestId, setChosenLabTestId] = useState("");
  const [labTestNotes, setLabTestNotes] = useState("");

  // Section 04: Unified Billing State
  const [generateInvoice, setGenerateInvoice] = useState(true);
  const [consultationFee, setConsultationFee] = useState(
    String(defaultConsultationFee)
  );
  const [medicineCharges, setMedicineCharges] = useState("0");
  const [discount, setDiscount] = useState("0");

  const [submitting, setSubmitting] = useState(false);
  const [lastSaved, setLastSaved] = useState<SavedConsultationResult | null>(null);

  const selectedPatient = patients.find((p) => p.dbId === selectedPatientDbId);

  const labChargesSum = selectedLabTests.reduce((sum, t) => sum + t.price, 0);
  const pendingDropdownLabPrice =
    chosenLabTestId && !selectedLabTests.some((t) => t.labTestId === chosenLabTestId)
      ? initialLabTests.find((t) => t.id === chosenLabTestId)?.price || 0
      : 0;
  const totalLabPreview = labChargesSum + pendingDropdownLabPrice;
  const netInvoiceTotal = Math.max(
    0,
    (parseFloat(consultationFee) || 0) +
    (parseFloat(medicineCharges) || 0) +
    totalLabPreview -
    (parseFloat(discount) || 0)
  );

  const updateMedicineRow = (
    index: number,
    field: keyof MedicineRow,
    value: string
  ) => {
    setMedicines((prev) =>
      prev.map((row, idx) => (idx === index ? { ...row, [field]: value } : row))
    );
  };

  const addMedicineRow = () => {
    setMedicines((prev) => [...prev, { ...EMPTY_MEDICINE_ROW }]);
  };

  const removeMedicineRow = (index: number) => {
    if (medicines.length <= 1) return;
    setMedicines((prev) => prev.filter((_, idx) => idx !== index));
  };

  const addLabTestItem = () => {
    if (!chosenLabTestId) {
      notify("Please select a lab test.");
      return;
    }
    const found = initialLabTests.find((t) => t.id === chosenLabTestId);
    if (!found) return;
    if (selectedLabTests.some((t) => t.labTestId === chosenLabTestId)) {
      notify("Lab test already added.");
      return;
    }
    setSelectedLabTests((prev) => [
      ...prev,
      {
        labTestId: found.id,
        testName: found.name,
        category: found.category,
        price: found.price,
        notes: labTestNotes,
      },
    ]);
    setChosenLabTestId("");
    setLabTestNotes("");
  };

  const removeLabTestItem = (index: number) => {
    setSelectedLabTests((prev) => prev.filter((_, idx) => idx !== index));
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const validMeds = medicines.filter((m) => m.medicine.trim().length > 0);
    if (validMeds.length === 0) {
      notify("Please enter at least one medicine.");
      return;
    }

    let labsToSave = [...selectedLabTests];
    if (
      chosenLabTestId &&
      !labsToSave.some((t) => t.labTestId === chosenLabTestId)
    ) {
      const found = initialLabTests.find((t) => t.id === chosenLabTestId);
      if (found) {
        labsToSave.push({
          labTestId: found.id,
          testName: found.name,
          category: found.category,
          price: found.price,
          notes: labTestNotes,
        });
      }
    }

    const formEl = event.currentTarget;
    const form = new FormData(formEl);
    setSubmitting(true);
    try {
      const saved = await createTreatment({
        patientId: String(form.get("patientId") || ""),
        appointmentId: initialAppointmentId || undefined,
        consultationDate: String(form.get("consultationDate") || ""),
        symptoms: String(form.get("symptoms") || ""),
        observations: String(form.get("observations") || ""),
        diagnosis: String(form.get("diagnosis") || ""),
        medicines: validMeds,
        labTests: labsToSave.map((t) => ({
          labTestId: t.labTestId,
          notes: t.notes,
        })),
        doctorNotes: String(form.get("notes") || ""),
        followUpDate: String(form.get("followup") || ""),
        generateInvoice,
        consultationFee: parseFloat(consultationFee) || 0,
        medicineCharges: parseFloat(medicineCharges) || 0,
        discount: parseFloat(discount) || 0,
      });
      setLastSaved(saved);
      formEl.reset();
      setSelectedPatientDbId("");
      setMedicines([{ ...EMPTY_MEDICINE_ROW }]);
      setSelectedLabTests([]);
      setChosenLabTestId("");
      setLabTestNotes("");
      setConsultationFee(String(defaultConsultationFee));
      setMedicineCharges("0");
      setDiscount("0");
      notify(
        `Consultation saved! Rx ${saved.prescriptionNo}${saved.invoiceNumber ? ` & Invoice ${saved.invoiceNumber}` : ""} created.`
      );
      router.refresh();
    } catch (err: any) {
      notify(err.message || "Failed to save consultation.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      {lastSaved && (
        <Panel
          style={{
            borderColor: "#a7f3d0",
            background: "#ecfdf5",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "12px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <CheckCircle2 size={22} style={{ color: "#047857" }} />
            <div>
              <strong style={{ color: "#065f46", display: "block" }}>
                Consultation Completed for {lastSaved.patientName}
              </strong>
              <small style={{ color: "#047857" }}>
                Rx: <strong>{lastSaved.prescriptionNo}</strong>
                {lastSaved.invoiceNumber
                  ? ` · Invoice: ${lastSaved.invoiceNumber} (₹${lastSaved.invoiceTotal.toLocaleString("en-IN")})`
                  : ""}
                {lastSaved.labTests.length > 0
                  ? ` · ${lastSaved.labTests.length} Lab Order(s) sent to Lab Dashboard`
                  : ""}
              </small>
            </div>
          </div>
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            <button
              type="button"
              className="button button-primary button-sm"
              onClick={async () => {
                const filename = `${lastSaved.prescriptionNo}_${lastSaved.patientName.replace(/\s+/g, "_")}.pdf`;
                if (paperRef.current) {
                  try {
                    await downloadElementAsPDF(paperRef.current, filename);
                    notify(`Downloaded ${lastSaved.prescriptionNo}.pdf`);
                    return;
                  } catch (err) {
                    console.error("Exact DOM PDF capture failed, using fallback:", err);
                  }
                }
                await downloadPrescriptionPDF({
                  clinicName: lastSaved.clinicName,
                  branchName: lastSaved.branchName,
                  logoUrl: lastSaved.logoUrl,
                  doctorName: lastSaved.doctorName,
                  doctorReg: lastSaved.doctorReg,
                  clinicPhone: lastSaved.clinicPhone,
                  patientName: lastSaved.patientName,
                  patientAge: lastSaved.patientAge,
                  patientGender: lastSaved.patientGender,
                  patientId: lastSaved.patientNumber,
                  date: lastSaved.date,
                  diagnosis: lastSaved.diagnosis,
                  items: lastSaved.items,
                  labTests: lastSaved.labTests,
                  instructions: lastSaved.instructions,
                  followUpDate: lastSaved.followUpDate,
                });
                void recordExportAudit({
                  format: "PDF",
                  module: "Prescription",
                  entityId: lastSaved.prescriptionNo,
                }).catch(() => {});
                notify(`Downloaded ${lastSaved.prescriptionNo}.pdf`);
              }}
            >
              <Download size={14} /> Download Prescription PDF
            </button>
            {lastSaved.invoiceNumber && (
              <Link href="/billing" className="button button-secondary button-sm">
                <ReceiptText size={14} /> Collect Payment
              </Link>
            )}
            <Link
              href={`/patients/${lastSaved.patientNumber}`}
              className="button button-secondary button-sm"
            >
              Patient Profile <ChevronRight size={14} />
            </Link>
          </div>
        </Panel>
      )}

      <div className="treatment-grid">
        <Panel>
          <form className="clinical-form" onSubmit={submit}>
            <div className="form-section-title">
              <span>01</span>
              <div>
                <h3>Consultation details</h3>
                <p>Core clinical context</p>
              </div>
            </div>
            <div className="form-grid">
              <label>
                Patient
                <select
                  name="patientId"
                  required
                  value={selectedPatientDbId}
                  onChange={(e) => setSelectedPatientDbId(e.target.value)}
                >
                  <option value="" disabled>
                    Select patient
                  </option>
                  {patients.map((p) => (
                    <option key={p.dbId} value={p.dbId}>
                      {p.name} ({p.id})
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Consultation date
                <input
                  type="date"
                  name="consultationDate"
                  defaultValue={new Date().toISOString().split("T")[0]}
                />
              </label>
            </div>
            <label>
              Symptoms
              <textarea
                name="symptoms"
                placeholder="Describe presenting symptoms, modalities, and duration..."
                required
              />
            </label>
            <div className="form-grid">
              <label>
                Clinical observations
                <textarea
                  name="observations"
                  placeholder="Vitals, appearance, temperament..."
                />
              </label>
              <label>
                Diagnosis
                <input name="diagnosis" placeholder="Primary assessment" required />
              </label>
            </div>

            <div
              className="form-section-title"
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "8px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                <span>02</span>
                <div>
                  <h3>Homeopathic prescription ({medicines.length})</h3>
                  <p>Add one or multiple remedies and dosages</p>
                </div>
              </div>
              <button
                type="button"
                className="button button-secondary button-sm"
                onClick={addMedicineRow}
              >
                <Plus size={15} /> Add medicine
              </button>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
              {medicines.map((row, idx) => (
                <div
                  key={idx}
                  style={{
                    padding: "12px",
                    border: "1px solid var(--line)",
                    borderRadius: "10px",
                    background: "var(--surface-soft)",
                    display: "flex",
                    flexDirection: "column",
                    gap: "8px",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                    }}
                  >
                    <small style={{ fontWeight: 700, color: "var(--muted)" }}>
                      REMEDY #{idx + 1}
                    </small>
                    {medicines.length > 1 && (
                      <button
                        type="button"
                        className="icon-button"
                        onClick={() => removeMedicineRow(idx)}
                        style={{ color: "var(--danger)" }}
                        title="Remove medicine"
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>
                  <div className="form-grid form-grid-4">
                    <label>
                      Medicine *
                      <input
                        value={row.medicine}
                        onChange={(e) =>
                          updateMedicineRow(idx, "medicine", e.target.value)
                        }
                        placeholder="e.g. Arnica Montana"
                        required
                      />
                    </label>
                    <label>
                      Potency
                      <select
                        value={row.potency}
                        onChange={(e) =>
                          updateMedicineRow(idx, "potency", e.target.value)
                        }
                      >
                        {POTENCIES.map((p) => (
                          <option key={p} value={p}>
                            {p}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Dosage
                      <input
                        value={row.dosage}
                        onChange={(e) =>
                          updateMedicineRow(idx, "dosage", e.target.value)
                        }
                        placeholder="4 pills, TDS"
                      />
                    </label>
                    <label>
                      Duration
                      <input
                        value={row.duration}
                        onChange={(e) =>
                          updateMedicineRow(idx, "duration", e.target.value)
                        }
                        placeholder="14 days"
                      />
                    </label>
                  </div>
                </div>
              ))}
            </div>

            <div className="form-section-title" style={{ marginTop: "0.75rem" }}>
              <span>03</span>
              <div>
                <h3>Prescribe Lab Tests ({selectedLabTests.length})</h3>
                <p>Diagnostic orders sent directly to Lab Dashboard</p>
              </div>
            </div>

            {selectedLabTests.map((t, idx) => (
              <div
                key={t.labTestId}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  padding: "8px 12px",
                  background: "var(--surface-soft)",
                  border: "1px solid var(--line)",
                  borderRadius: "8px",
                }}
              >
                <div>
                  <strong>{t.testName}</strong> ({t.category}) — ₹{t.price}
                  {t.notes && (
                    <small style={{ display: "block", color: "#d97706" }}>
                      Note: {t.notes}
                    </small>
                  )}
                </div>
                <button
                  type="button"
                  className="icon-button"
                  onClick={() => removeLabTestItem(idx)}
                  style={{ color: "var(--danger)" }}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            ))}

            <div className="form-grid" style={{ alignItems: "end" }}>
              <label>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <FlaskConical size={14} /> Select Diagnostic Test
                </span>
                <select
                  value={chosenLabTestId}
                  onChange={(e) => setChosenLabTestId(e.target.value)}
                >
                  <option value="">-- Choose Lab Test (Optional) --</option>
                  {initialLabTests.map((test) => (
                    <option key={test.id} value={test.id}>
                      {test.name} ({test.category}) — ₹{test.price}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Lab Test Notes (Optional)
                <input
                  value={labTestNotes}
                  onChange={(e) => setLabTestNotes(e.target.value)}
                  placeholder="e.g. Fasting sample / Urgent"
                />
              </label>
            </div>
            <button
              type="button"
              className="button button-secondary button-sm"
              style={{ alignSelf: "flex-start" }}
              onClick={addLabTestItem}
            >
              <Plus size={14} /> Add Lab Test
            </button>

            <label>
              Instructions &amp; Doctor Notes
              <textarea
                name="notes"
                placeholder="Dietary restrictions, clinical rationale, and patient instructions..."
              />
            </label>
            <div className="form-grid">
              <label>
                Follow-up date
                <input name="followup" type="date" />
              </label>
              <label>
                Reminder channel
                <select name="channel">
                  <option>WhatsApp + SMS</option>
                  <option>WhatsApp only</option>
                  <option>SMS only</option>
                </select>
              </label>
            </div>

            {/* Section 04: Auto Billing */}
            <div className="form-section-title" style={{ marginTop: "0.75rem" }}>
              <span>04</span>
              <div>
                <h3>Billing Summary (Auto-Invoice)</h3>
                <p>Creates a pending invoice for Reception / Billing automatically</p>
              </div>
            </div>

            <label
              style={{
                display: "flex",
                alignItems: "center",
                gap: "8px",
                cursor: "pointer",
                fontWeight: 500,
              }}
            >
              <input
                type="checkbox"
                checked={generateInvoice}
                onChange={(e) => setGenerateInvoice(e.target.checked)}
              />
              Auto-generate billing invoice when saving consultation
            </label>

            {generateInvoice && (
              <div
                style={{
                  padding: "12px",
                  borderRadius: "10px",
                  border: "1px solid var(--line)",
                  background: "var(--surface-soft)",
                  display: "flex",
                  flexDirection: "column",
                  gap: "10px",
                }}
              >
                <div className="form-grid form-grid-4">
                  <label>
                    Consultation (₹)
                    <input
                      type="number"
                      min="0"
                      value={consultationFee}
                      onChange={(e) => setConsultationFee(e.target.value)}
                    />
                  </label>
                  <label>
                    Medicines (₹)
                    <input
                      type="number"
                      min="0"
                      value={medicineCharges}
                      onChange={(e) => setMedicineCharges(e.target.value)}
                    />
                  </label>
                  <label>
                    Lab Tests (₹)
                    <input type="number" value={totalLabPreview} readOnly />
                  </label>
                  <label>
                    Discount (₹)
                    <input
                      type="number"
                      min="0"
                      value={discount}
                      onChange={(e) => setDiscount(e.target.value)}
                    />
                  </label>
                </div>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    fontSize: "0.9rem",
                  }}
                >
                  <span style={{ color: "var(--muted)" }}>
                    Invoice Net Total (sent to Billing as Pending):
                  </span>
                  <strong style={{ fontSize: "1.05rem", color: "var(--primary)" }}>
                    ₹{netInvoiceTotal.toLocaleString("en-IN")}
                  </strong>
                </div>
              </div>
            )}

            <div className="form-footer">
              <span>
                <ShieldCheck size={16} /> Creates Treatment, Prescription, Lab Orders, Follow-Up &amp; Invoice in one click.
              </span>
              <button className="button button-primary" type="submit" disabled={submitting}>
                <FileCheck2 size={17} /> {submitting ? "Saving..." : "Complete Consultation"}
              </button>
            </div>
          </form>
        </Panel>
        <aside className="page-stack">
          <Panel className="patient-context-card">
            <div className="panel-heading">
              <h3>Patient context</h3>
              <Search size={17} />
            </div>
            {selectedPatient ? (
              <div style={{ display: "flex", flexDirection: "column", gap: "10px", fontSize: "0.875rem" }}>
                <div>
                  <strong style={{ fontSize: "1rem", display: "block" }}>{selectedPatient.name}</strong>
                  <small style={{ color: "var(--muted)" }}>
                    {selectedPatient.id} · {selectedPatient.mobile}
                  </small>
                </div>
                <div>
                  <small style={{ color: "var(--muted)", display: "block" }}>Primary condition</small>
                  <strong>{selectedPatient.condition || "Not noted"}</strong>
                </div>
                {selectedPatient.chiefComplaint && (
                  <div>
                    <small style={{ color: "var(--muted)", display: "block" }}>Chief complaint</small>
                    <span>{selectedPatient.chiefComplaint}</span>
                  </div>
                )}
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    color: selectedPatient.allergyHistory ? "#b45309" : "#047857",
                  }}
                >
                  <AlertCircle size={14} />
                  <span>
                    {selectedPatient.allergyHistory
                      ? `Allergies: ${selectedPatient.allergyHistory}`
                      : "No known allergies"}
                  </span>
                </div>
                <Link
                  href={`/patients/${selectedPatient.id}`}
                  className="button button-secondary button-sm"
                  style={{ marginTop: 4, justifyContent: "center" }}
                >
                  Open full record <ChevronRight size={14} />
                </Link>
              </div>
            ) : (
              <div className="empty-context">
                <UserRound size={24} />
                <strong>Select a patient</strong>
                <span>Recent history and allergies will appear here.</span>
              </div>
            )}
          </Panel>
          <Panel className="ai-note">
            <Sparkles size={20} />
            <h3>Single-step consultation</h3>
            <p>
              Enter details once here: Prescription PDF, Lab Orders, Pharmacy
              Dispense Queue, Follow-Up, and Billing Invoice are all generated
              automatically.
            </p>
          </Panel>
        </aside>
      </div>
      <Panel>
        <div className="panel-heading" id="treatment-history">
          <div>
            <span className="panel-kicker">IMMUTABLE HISTORY</span>
            <h3>Recent consultation records</h3>
          </div>
          <button
            className="button button-secondary"
            onClick={() => {
              downloadCSV(history, "consultations_export");
              void recordExportAudit({
                format: "CSV",
                module: "Treatment",
                count: history.length,
              }).catch(() => {});
              notify(`Exported ${history.length} consultation records.`);
            }}
          >
            <Download size={16} /> Export
          </button>
        </div>
        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Patient</th>
                <th>Diagnosis</th>
                <th>Medicine</th>
                <th>Follow-up</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {history.map((item) => (
                <tr key={item.id}>
                  <td>{item.date}</td>
                  <td>
                    <strong>{item.patient}</strong>
                  </td>
                  <td>{item.diagnosis}</td>
                  <td>{item.medicine}</td>
                  <td>{item.followup}</td>
                  <td>
                    {item.patientNumber ? (
                      <Link
                        className="icon-button"
                        href={`/patients/${item.patientNumber}`}
                        title="Open patient profile"
                      >
                        <ChevronRight size={16} />
                      </Link>
                    ) : (
                      <span className="icon-button">
                        <ChevronRight size={16} />
                      </span>
                    )}
                  </td>
                </tr>
              ))}
              {history.length === 0 && (
                <tr>
                  <td colSpan={6} style={{ textAlign: "center", padding: "2rem", color: "var(--muted)" }}>
                    No consultation records yet. Save your first consultation above.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Panel>
      {lastSaved && (
        <div
          aria-hidden="true"
          style={{
            position: "fixed",
            left: "-10000px",
            top: 0,
            width: "794px",
            pointerEvents: "none",
            zIndex: -1,
          }}
        >
          <PrescriptionPaper
            ref={paperRef}
            clinicName={lastSaved.clinicName}
            branchName={lastSaved.branchName}
            clinicPhone={lastSaved.clinicPhone}
            clinicAddress={lastSaved.clinicAddress}
            clinicRegNo={lastSaved.clinicRegNo}
            doctorName={lastSaved.doctorName}
            doctorQualification={lastSaved.doctorQualification}
            doctorRegNo={lastSaved.doctorReg}
            logoUrl={lastSaved.logoUrl}
            patientName={lastSaved.patientName}
            patientAge={lastSaved.patientAge}
            patientGender={lastSaved.patientGender}
            patientId={lastSaved.patientNumber}
            dateLabel={lastSaved.date}
            diagnosis={lastSaved.diagnosis}
            items={lastSaved.items}
            labTests={lastSaved.labTests}
            instructions={lastSaved.instructions}
            followUpDate={lastSaved.followUpDate}
          />
        </div>
      )}
    </>
  );
}
