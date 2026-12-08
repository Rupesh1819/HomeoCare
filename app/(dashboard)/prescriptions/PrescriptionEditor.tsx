"use client";

import { useState, useEffect, useRef } from "react";
import { Download, FileCheck2, History, MessageCircleMore, Plus, Printer, RefreshCw, Search, Trash } from "lucide-react";
import { useAppStore } from "@/lib/store";
import { PageHeader } from "@/components/ui/PageHeader";
import { Panel } from "@/components/ui/Panel";
import { PrescriptionPaper } from "@/components/prescriptions/PrescriptionPaper";
import { createPrescription, deletePrescription } from "@/app/actions/prescriptions";
import { getLabTests, seedDefaultLabTests } from "@/app/actions/lab";
import { useRouter } from "next/navigation";
import { downloadElementAsPDF, downloadPrescriptionPDF } from "@/lib/pdf";
import { recordExportAudit } from "@/app/actions/audit";
import Link from "next/link";

type Patient = {
  dbId: string;
  id: string; // patientNumber
  name: string;
  age: number;
  gender: string;
};

type SavedPrescription = {
  id: string;
  prescriptionNo: string;
  date: string;
  patientId: string;
  patientNumber: string;
  patientName: string;
  patientAge: number;
  patientGender: string;
  doctorName: string;
  doctorQualification?: string;
  doctorRegNo?: string;
  diagnosis: string;
  instructions: string;
  followUpDate: string;
  items: { medicine: string; potency: string; dosage: string }[];
  labTests: { id: string; name: string; status: string }[];
};

type ClinicSettingsInfo = {
  name: string;
  branchName: string;
  phone: string;
  logoUrl?: string;
  registrationNumber?: string;
  branchAddress?: string;
  operatingHours?: string;
};

type CurrentDoctorInfo = {
  name: string;
  qualification?: string;
  registrationNo?: string;
};

type MedicineItem = {
  medicine: string;
  potency: string;
  dosage: string;
};

type PrescribedLabTest = {
  labTestId: string;
  testName: string;
  category: string;
  price: number;
  notes: string;
};

type LabTestOption = {
  id: string;
  name: string;
  category: string;
  price: number;
  active: boolean;
};

export function PrescriptionEditor({
  patients,
  prescriptions = [],
  clinicSettings,
  currentDoctor,
  initialLabTests = [],
  defaultConsultationFee = 500,
  canDelete = false,
}: {
  patients: Patient[];
  prescriptions?: SavedPrescription[];
  clinicSettings?: ClinicSettingsInfo;
  currentDoctor?: CurrentDoctorInfo;
  initialLabTests?: LabTestOption[];
  defaultConsultationFee?: number;
  canDelete?: boolean;
}) {
  const { notify } = useAppStore();
  const router = useRouter();
  const paperRef = useRef<HTMLElement | null>(null);
  const historyPaperRef = useRef<HTMLElement | null>(null);
  const [historyPdfTarget, setHistoryPdfTarget] = useState<SavedPrescription | null>(null);
  const [downloadingHistoryId, setDownloadingHistoryId] = useState<string | null>(null);
  const [deletingRxId, setDeletingRxId] = useState<string | null>(null);
  const [savedPrescriptions, setSavedPrescriptions] = useState<SavedPrescription[]>(prescriptions);
  const [activeView, setActiveView] = useState<"editor" | "history">("editor");
  const [historySearch, setHistorySearch] = useState("");
  const [selectedPatientId, setSelectedPatientId] = useState("");
  const [symptoms, setSymptoms] = useState("");
  const [diagnosis, setDiagnosis] = useState("Chronic Migraine");
  const [consultationDate, setConsultationDate] = useState(
    new Date().toISOString().split("T")[0]
  );
  const [instructions, setInstructions] = useState(
    "Take on an empty stomach. Avoid coffee, mint, and strong fragrances during the course."
  );
  const [followUpDate, setFollowUpDate] = useState("");

  // Billing Summary state
  const [generateInvoice, setGenerateInvoice] = useState(true);
  const [consultationFee, setConsultationFee] = useState(defaultConsultationFee);
  const [medicineCharges, setMedicineCharges] = useState(100);
  const [medicineChargesEdited, setMedicineChargesEdited] = useState(false);
  const [discount, setDiscount] = useState(0);

  // Medicines state
  const [items, setItems] = useState<MedicineItem[]>([
    { medicine: "Natrum Muriaticum", potency: "200C", dosage: "4 pills, once daily" },
  ]);

  const [newMedicine, setNewMedicine] = useState("");
  const [newPotency, setNewPotency] = useState("200C");
  const [newDosage, setNewDosage] = useState("4 pills, once daily");

  // Lab Tests state
  const [availableLabTests, setAvailableLabTests] = useState<LabTestOption[]>(initialLabTests);
  const [selectedLabTests, setSelectedLabTests] = useState<PrescribedLabTest[]>([]);
  const [chosenLabTestId, setChosenLabTestId] = useState("");
  const [labTestNotes, setLabTestNotes] = useState("");

  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setSavedPrescriptions(prescriptions);
  }, [prescriptions]);

  const handleDeletePrescription = async (rx: SavedPrescription) => {
    if (
      !window.confirm(
        `Delete prescription ${rx.prescriptionNo} for ${rx.patientName}? This action is logged in the audit trail.`
      )
    ) {
      return;
    }
    setDeletingRxId(rx.id);
    try {
      await deletePrescription(rx.id);
      setSavedPrescriptions((prev) => prev.filter((p) => p.id !== rx.id));
      notify(`Prescription ${rx.prescriptionNo} deleted.`);
      router.refresh();
    } catch (err: any) {
      notify(err?.message || "Failed to delete prescription.");
    } finally {
      setDeletingRxId(null);
    }
  };

  const refreshLabTests = async () => {
    try {
      const tests = await getLabTests();
      setAvailableLabTests(tests.filter((t: any) => t.active));
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    if (initialLabTests.length === 0) {
      refreshLabTests();
    }
  }, [initialLabTests.length]);

  useEffect(() => {
    if (!historyPdfTarget) return;
    let cancelled = false;

    const frameId = requestAnimationFrame(async () => {
      const target = historyPdfTarget;
      const filename = `${target.prescriptionNo}_${target.patientName.replace(/\s+/g, "_")}.pdf`;
      try {
        if (historyPaperRef.current) {
          await downloadElementAsPDF(historyPaperRef.current, filename);
        } else {
          await downloadPrescriptionPDF({
            clinicName: clinicSettings?.name || "",
            branchName: clinicSettings?.branchName || "",
            clinicAddress: clinicSettings?.branchAddress || "",
            timings: clinicSettings?.operatingHours || "",
            logoUrl: clinicSettings?.logoUrl || "/logo.png",
            doctorName: target.doctorName,
            doctorDegrees: target.doctorQualification
              ? [target.doctorQualification]
              : [],
            doctorReg: target.doctorRegNo || "",
            clinicPhone: clinicSettings?.phone || "",
            patientName: target.patientName,
            patientAge: target.patientAge,
            patientGender: target.patientGender,
            patientId: target.patientNumber,
            date: target.date,
            diagnosis: target.diagnosis,
            items: target.items,
            labTests: target.labTests.map((t) => ({ name: t.name })),
            instructions: target.instructions,
            followUpDate: target.followUpDate,
          });
        }
        void recordExportAudit({
          format: "PDF",
          module: "Prescription",
          entityId: target.id,
        }).catch(() => {});
        if (!cancelled) {
          notify(`Downloaded ${target.prescriptionNo}.pdf`);
        }
      } catch (err) {
        console.error("History PDF capture failed, using fallback:", err);
        await downloadPrescriptionPDF({
          clinicName: clinicSettings?.name || "",
          branchName: clinicSettings?.branchName || "",
          clinicAddress: clinicSettings?.branchAddress || "",
          timings: clinicSettings?.operatingHours || "",
          logoUrl: clinicSettings?.logoUrl || "/logo.png",
          doctorName: target.doctorName,
          doctorDegrees: target.doctorQualification
            ? [target.doctorQualification]
            : [],
          doctorReg: target.doctorRegNo || "",
          clinicPhone: clinicSettings?.phone || "",
          patientName: target.patientName,
          patientAge: target.patientAge,
          patientGender: target.patientGender,
          patientId: target.patientNumber,
          date: target.date,
          diagnosis: target.diagnosis,
          items: target.items,
          labTests: target.labTests.map((t) => ({ name: t.name })),
          instructions: target.instructions,
          followUpDate: target.followUpDate,
        });
        void recordExportAudit({
          format: "PDF",
          module: "Prescription",
          entityId: target.id,
        }).catch(() => {});
        if (!cancelled) {
          notify(`Downloaded ${target.prescriptionNo}.pdf`);
        }
      } finally {
        if (!cancelled) {
          setHistoryPdfTarget(null);
          setDownloadingHistoryId(null);
        }
      }
    });

    return () => {
      cancelled = true;
      cancelAnimationFrame(frameId);
    };
  }, [historyPdfTarget, clinicSettings, notify]);

  const selectedPatient = patients.find((p) => p.dbId === selectedPatientId);

  const addMedicineItem = () => {
    if (!newMedicine) {
      notify("Please enter a medicine name.");
      return;
    }
    const nextItems = [...items, { medicine: newMedicine, potency: newPotency, dosage: newDosage }];
    setItems(nextItems);
    if (!medicineChargesEdited) {
      setMedicineCharges(nextItems.length * 100);
    }
    setNewMedicine("");
  };

  const removeMedicineItem = (index: number) => {
    const nextItems = items.filter((_, i) => i !== index);
    setItems(nextItems);
    if (!medicineChargesEdited) {
      setMedicineCharges(nextItems.length * 100);
    }
  };

  const addLabTestItem = () => {
    if (!chosenLabTestId) {
      notify("Please select a lab test.");
      return;
    }
    const found = availableLabTests.find((t) => t.id === chosenLabTestId);
    if (!found) return;

    if (selectedLabTests.some((t) => t.labTestId === chosenLabTestId)) {
      notify("Test is already added to prescription.");
      return;
    }

    setSelectedLabTests([
      ...selectedLabTests,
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
    setSelectedLabTests(selectedLabTests.filter((_, i) => i !== index));
  };

  const totalLabFee = selectedLabTests.reduce((sum, t) => sum + t.price, 0);
  const estimatedBillTotal = Math.max(
    0,
    Number(consultationFee || 0) + Number(medicineCharges || 0) + totalLabFee - Number(discount || 0)
  );

  const handleSave = async () => {
    if (!selectedPatientId) {
      notify("Please select a patient.");
      return;
    }

    // Include currently selected dropdown test if user forgot to click "+ Add Lab Test"
    let testsToSave = [...selectedLabTests];
    if (
      chosenLabTestId &&
      !testsToSave.some((t) => t.labTestId === chosenLabTestId)
    ) {
      const found = availableLabTests.find((t) => t.id === chosenLabTestId);
      if (found) {
        testsToSave.push({
          labTestId: found.id,
          testName: found.name,
          category: found.category,
          price: found.price,
          notes: labTestNotes,
        });
        setSelectedLabTests(testsToSave);
        setChosenLabTestId("");
        setLabTestNotes("");
      }
    }

    if (items.length === 0 && testsToSave.length === 0) {
      notify("Please add at least one medicine or lab test.");
      return;
    }

    setSaving(true);
    try {
      await createPrescription({
        patientId: selectedPatientId,
        diagnosis,
        symptoms: symptoms.trim() || undefined,
        items,
        labTests: testsToSave.map((t) => ({
          labTestId: t.labTestId,
          notes: t.notes,
        })),
        instructions,
        followUpDate: followUpDate || undefined,
        generateInvoice,
        consultationFee,
        medicineCharges,
        discount,
      });
      notify(
        generateInvoice
          ? "Prescription, Lab Orders & Invoice saved successfully!"
          : "Prescription & Lab Orders saved successfully!"
      );
      router.refresh();
    } catch (err: any) {
      notify(`Failed to save: ${err.message || err}`);
    } finally {
      setSaving(false);
    }
  };

  const handlePrint = () => {
    void recordExportAudit({
      format: "PRINT",
      module: "Prescription",
      entityId: selectedPatientId || undefined,
    }).catch(() => {});
    window.print();
  };

  const filteredHistory = savedPrescriptions.filter((rx) =>
    `${rx.prescriptionNo} ${rx.patientName} ${rx.patientNumber} ${rx.diagnosis}`
      .toLowerCase()
      .includes(historySearch.toLowerCase())
  );

  return (
    <div className="page-stack">
      <PageHeader
        title="Prescription generator"
        description="Create a professional, secure prescription ready for print or patient delivery."
        action={
          <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
            <button
              className={`button ${activeView === "history" ? "button-primary" : "button-secondary"}`}
              onClick={() => setActiveView(activeView === "editor" ? "history" : "editor")}
            >
              <History size={16} />{" "}
              {activeView === "editor"
                ? `History (${savedPrescriptions.length})`
                : "New Prescription"}
            </button>
            {activeView === "editor" && (
              <button className="button button-primary" onClick={handleSave} disabled={saving}>
                <FileCheck2 size={17} /> {saving ? "Saving..." : "Save prescription"}
              </button>
            )}
          </div>
        }
      />

      {activeView === "history" ? (
        <Panel>
          <div className="panel-heading" style={{ flexWrap: "wrap", gap: "1rem" }}>
            <div>
              <span className="panel-kicker">ISSUED PRESCRIPTIONS</span>
              <h3>Prescription History ({filteredHistory.length})</h3>
            </div>
            <div className="search-field" style={{ minWidth: 260 }}>
              <Search size={16} />
              <input
                placeholder="Search Rx no, patient, diagnosis..."
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
              />
            </div>
          </div>

          {filteredHistory.length === 0 ? (
            <div style={{ padding: "2.5rem", textAlign: "center", color: "var(--muted)" }}>
              No saved prescriptions match your search.
            </div>
          ) : (
            <div className="data-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Rx No</th>
                    <th>Date</th>
                    <th>Patient</th>
                    <th>Diagnosis</th>
                    <th>Remedies &amp; Lab Tests</th>
                    <th style={{ textAlign: "right" }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredHistory.map((rx) => (
                    <tr key={rx.id}>
                      <td><strong>{rx.prescriptionNo}</strong></td>
                      <td>{rx.date}</td>
                      <td>
                        <Link href={`/patients/${rx.patientNumber}`}>
                          <strong>{rx.patientName}</strong>
                        </Link>
                        <br />
                        <small style={{ color: "var(--muted)" }}>{rx.patientNumber}</small>
                      </td>
                      <td>{rx.diagnosis}</td>
                      <td>
                        {rx.items.map((item, i) => (
                          <div key={i} style={{ fontSize: "0.85rem" }}>
                            {item.medicine} ({item.potency}) — {item.dosage}
                          </div>
                        ))}
                        {rx.labTests.length > 0 && (
                          <div style={{ fontSize: "0.78rem", color: "#0284c7", marginTop: 4 }}>
                            Labs: {rx.labTests.map((t) => t.name).join(", ")}
                          </div>
                        )}
                      </td>
                      <td style={{ textAlign: "right" }}>
                        <div style={{ display: "inline-flex", gap: "6px", justifyContent: "flex-end" }}>
                          <button
                            className="button button-secondary button-sm"
                            disabled={downloadingHistoryId === rx.id}
                            onClick={() => {
                              setDownloadingHistoryId(rx.id);
                              setHistoryPdfTarget(rx);
                            }}
                          >
                            <Download size={14} />{" "}
                            {downloadingHistoryId === rx.id ? "Generating..." : "PDF"}
                          </button>
                          {canDelete && (
                            <button
                              type="button"
                              className="button button-secondary button-sm"
                              style={{ color: "#b91c1c", borderColor: "#fecaca" }}
                              disabled={deletingRxId === rx.id}
                              onClick={() => handleDeletePrescription(rx)}
                              title={`Delete ${rx.prescriptionNo}`}
                            >
                              <Trash size={14} />{" "}
                              {deletingRxId === rx.id ? "Deleting..." : "Delete"}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      ) : (
      <div className="prescription-layout">
        <Panel className="prescription-editor">
          <div className="form-section-title">
            <span>01</span>
            <div>
              <h3>Patient &amp; consultation</h3>
              <p>Prescription context</p>
            </div>
          </div>
          <label>
            Patient
            <select
              value={selectedPatientId}
              onChange={(e) => setSelectedPatientId(e.target.value)}
              className="input-field"
            >
              <option value="">-- Select Patient --</option>
              {patients.map((p) => (
                <option key={p.dbId} value={p.dbId}>
                  {p.name} · {p.id}
                </option>
              ))}
            </select>
          </label>
          <div className="form-grid">
            <label>
              Consultation date
              <input
                type="date"
                value={consultationDate}
                onChange={(e) => setConsultationDate(e.target.value)}
              />
            </label>
            <label>
              Diagnosis
              <input value={diagnosis} onChange={(e) => setDiagnosis(e.target.value)} />
            </label>
          </div>
          <label>
            Presenting symptoms (optional)
            <input
              placeholder="e.g. Throbbing headache worse in sun, sensitivity to light"
              value={symptoms}
              onChange={(e) => setSymptoms(e.target.value)}
            />
          </label>

          <div className="form-section-title">
            <span>02</span>
            <div>
              <h3>Medicine list</h3>
              <p>Current remedies added</p>
            </div>
          </div>

          {items.map((item, index) => (
            <div
              key={index}
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                padding: "8px 12px",
                background: "var(--panel-bg)",
                border: "1px solid var(--line)",
                borderRadius: "6px",
                marginBottom: "8px",
              }}
            >
              <div>
                <strong>{item.medicine}</strong> ({item.potency}) — <small>{item.dosage}</small>
              </div>
              <button
                className="icon-button"
                onClick={() => removeMedicineItem(index)}
                style={{ color: "var(--red-600)" }}
              >
                <Trash size={16} />
              </button>
            </div>
          ))}

          <div
            style={{
              padding: "16px",
              border: "1px dashed var(--line)",
              borderRadius: "8px",
              marginTop: "16px",
            }}
          >
            <h4>Add Medicine</h4>
            <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginTop: "8px" }}>
              <label>
                Medicine name
                <input
                  placeholder="e.g. Sulphur"
                  value={newMedicine}
                  onChange={(e) => setNewMedicine(e.target.value)}
                />
              </label>
              <div className="form-grid">
                <label>
                  Potency
                  <select value={newPotency} onChange={(e) => setNewPotency(e.target.value)}>
                    <option>30C</option>
                    <option>200C</option>
                    <option>1M</option>
                    <option>10M</option>
                    <option>LM1</option>
                    <option>LM2</option>
                    <option>Mother Tincture (Q)</option>
                  </select>
                </label>
                <label>
                  Dosage
                  <input
                    value={newDosage}
                    onChange={(e) => setNewDosage(e.target.value)}
                    placeholder="e.g. 4 pills, once daily"
                  />
                </label>
              </div>
              <button
                type="button"
                className="button button-secondary"
                onClick={addMedicineItem}
                style={{ alignSelf: "flex-end", marginTop: "8px" }}
              >
                <Plus size={16} /> Add to list
              </button>
            </div>
          </div>

          {/* Section 03: Prescribe Lab Tests */}
          <div className="form-section-title" style={{ marginTop: "1.5rem" }}>
            <span>03</span>
            <div>
              <h3>Prescribe Lab Tests</h3>
              <p>Diagnostic orders for Lab Assistant</p>
            </div>
          </div>

          {selectedLabTests.map((t, idx) => (
            <div
              key={idx}
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                padding: "8px 12px",
                background: "var(--panel-bg)",
                border: "1px solid var(--line)",
                borderRadius: "6px",
                marginBottom: "8px",
              }}
            >
              <div>
                <strong>{t.testName}</strong> ({t.category}) — ₹{t.price}
                {t.notes && <small style={{ display: "block", color: "#d97706" }}>Note: {t.notes}</small>}
              </div>
              <button
                className="icon-button"
                onClick={() => removeLabTestItem(idx)}
                style={{ color: "var(--red-600)" }}
              >
                <Trash size={16} />
              </button>
            </div>
          ))}

          <div
            style={{
              padding: "16px",
              border: "1px dashed var(--line)",
              borderRadius: "8px",
              marginTop: "8px",
            }}
          >
            <h4>Add Lab Test</h4>
            <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginTop: "8px" }}>
              <label>
                Select Test
                <select
                  value={chosenLabTestId}
                  onChange={(e) => setChosenLabTestId(e.target.value)}
                >
                  <option value="">-- Choose Diagnostic Test --</option>
                  {availableLabTests.map((test) => (
                    <option key={test.id} value={test.id}>
                      {test.name} ({test.category}) — ₹{test.price}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                Test Notes / Instructions (Optional)
                <input
                  placeholder="e.g. Fasting sample required / Morning sample / Urgent"
                  value={labTestNotes}
                  onChange={(e) => setLabTestNotes(e.target.value)}
                />
              </label>

              <div style={{ display: "flex", gap: "8px", justifyContent: "flex-end", marginTop: "4px", flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="button button-secondary button-sm"
                  onClick={refreshLabTests}
                  title="Reload lab tests from Lab Master"
                >
                  <RefreshCw size={14} /> Refresh list
                </button>
                {availableLabTests.length === 0 && (
                  <button
                    type="button"
                    className="button button-secondary button-sm"
                    onClick={async () => {
                      await seedDefaultLabTests();
                      await refreshLabTests();
                      notify("Default lab tests loaded!");
                    }}
                  >
                    Load Default Tests
                  </button>
                )}
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={addLabTestItem}
                >
                  <Plus size={16} /> Add Lab Test
                </button>
              </div>
            </div>
          </div>

          <div className="form-section-title" style={{ marginTop: "1.5rem" }}>
            <span>04</span>
            <div>
              <h3>General Instructions</h3>
              <p>Dietary restrictions and follow up</p>
            </div>
          </div>
          <label>
            Instructions
            <textarea
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
            />
          </label>
          <label>
            Follow-up date
            <input
              type="date"
              value={followUpDate}
              onChange={(e) => setFollowUpDate(e.target.value)}
            />
          </label>

          <div
            style={{
              marginTop: "1rem",
              padding: "12px 14px",
              borderRadius: "10px",
              background: "var(--surface-alt)",
              border: "1px solid var(--line)",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
              <div>
                <strong style={{ fontSize: "0.95rem" }}>Auto-Generate Invoice</strong>
                <div style={{ fontSize: "0.8rem", color: "var(--muted)" }}>
                  Sent straight to Billing &amp; Front Desk queue
                </div>
              </div>
              <input
                type="checkbox"
                checked={generateInvoice}
                onChange={(e) => setGenerateInvoice(e.target.checked)}
                style={{ width: "18px", height: "18px", cursor: "pointer" }}
              />
            </div>

            {generateInvoice && (
              <>
                <div className="form-grid">
                  <label>
                    Consultation Fee (₹)
                    <input
                      type="number"
                      min="0"
                      value={consultationFee}
                      onChange={(e) => setConsultationFee(Number(e.target.value) || 0)}
                    />
                  </label>
                  <label>
                    Medicine Charges (₹)
                    <input
                      type="number"
                      min="0"
                      value={medicineCharges}
                      onChange={(e) => {
                        setMedicineCharges(Number(e.target.value) || 0);
                        setMedicineChargesEdited(true);
                      }}
                    />
                  </label>
                  <label>
                    Lab Charges (₹)
                    <input
                      type="number"
                      value={totalLabFee}
                      readOnly
                      style={{ background: "var(--surface)", color: "var(--muted)" }}
                    />
                  </label>
                  <label>
                    Discount (₹)
                    <input
                      type="number"
                      min="0"
                      value={discount}
                      onChange={(e) => setDiscount(Number(e.target.value) || 0)}
                    />
                  </label>
                </div>
                <div
                  style={{
                    marginTop: "8px",
                    display: "flex",
                    justifyContent: "space-between",
                    fontWeight: 700,
                    fontSize: "0.95rem",
                  }}
                >
                  <span>Net Bill Total:</span>
                  <span>₹{estimatedBillTotal}</span>
                </div>
              </>
            )}
          </div>
        </Panel>

        <div className="prescription-preview-wrap">
          <div className="prescription-actions">
            <span>Live preview</span>
            <button className="button button-secondary" onClick={handlePrint}>
              <Printer size={16} /> Print
            </button>
            <button
              className="button button-secondary"
              onClick={async () => {
                if (!selectedPatient) {
                  notify("Select a patient first.");
                  return;
                }
                const filename = `Prescription_${selectedPatient.name.replace(/\s+/g, "_")}.pdf`;
                if (paperRef.current) {
                  try {
                    await downloadElementAsPDF(paperRef.current, filename);
                    void recordExportAudit({
                      format: "PDF",
                      module: "Prescription",
                      entityId: selectedPatient.dbId,
                    }).catch(() => {});
                    notify("Prescription PDF downloaded!");
                    return;
                  } catch (err) {
                    console.error("Exact DOM PDF capture failed, using fallback:", err);
                  }
                }
                await downloadPrescriptionPDF({
                  clinicName: clinicSettings?.name || "",
                  branchName: clinicSettings?.branchName || "",
                  clinicAddress: clinicSettings?.branchAddress || "",
                  timings: clinicSettings?.operatingHours || "",
                  logoUrl: clinicSettings?.logoUrl || "/logo.png",
                  doctorName: currentDoctor?.name || "",
                  doctorDegrees: currentDoctor?.qualification
                    ? [currentDoctor.qualification]
                    : [],
                  doctorReg: currentDoctor?.registrationNo || "",
                  clinicPhone: clinicSettings?.phone || "",
                  patientName: selectedPatient.name,
                  patientAge: selectedPatient.age,
                  patientGender: selectedPatient.gender,
                  patientId: selectedPatient.id,
                  date: new Date(consultationDate).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" }),
                  diagnosis,
                  items,
                  labTests: selectedLabTests.map((t) => ({
                    name: t.testName,
                    category: t.category,
                    notes: t.notes,
                  })),
                  instructions,
                  followUpDate: followUpDate ? new Date(followUpDate).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" }) : "",
                });
                void recordExportAudit({
                  format: "PDF",
                  module: "Prescription",
                  entityId: selectedPatient.dbId,
                }).catch(() => {});
                notify("Prescription PDF downloaded!");
              }}
            >
              <Download size={16} /> PDF
            </button>
            <button
              className="button button-whatsapp"
              onClick={() =>
                notify(
                  "Direct WhatsApp prescription dispatch requires consent verification. Open the WhatsApp module to send an approved template."
                )
              }
            >
              <MessageCircleMore size={16} /> WhatsApp
            </button>
          </div>
          <PrescriptionPaper
            ref={paperRef}
            clinicName={clinicSettings?.name}
            branchName={clinicSettings?.branchName}
            clinicPhone={clinicSettings?.phone}
            clinicAddress={clinicSettings?.branchAddress}
            operatingHours={clinicSettings?.operatingHours}
            clinicRegNo={clinicSettings?.registrationNumber}
            doctorName={currentDoctor?.name}
            doctorQualification={currentDoctor?.qualification}
            doctorRegNo={currentDoctor?.registrationNo}
            logoUrl={clinicSettings?.logoUrl || "/logo.png"}
            patientName={selectedPatient?.name}
            patientAge={selectedPatient?.age}
            patientGender={selectedPatient?.gender}
            patientId={selectedPatient?.id}
            dateLabel={new Date(consultationDate).toLocaleDateString("en-IN", {
              day: "2-digit",
              month: "short",
              year: "numeric",
            })}
            diagnosis={diagnosis}
            items={items}
            labTests={selectedLabTests.map((t) => ({
              name: t.testName,
              category: t.category,
              notes: t.notes,
            }))}
            instructions={instructions}
            followUpDate={
              followUpDate
                ? new Date(followUpDate).toLocaleDateString("en-IN", {
                    day: "2-digit",
                    month: "short",
                    year: "numeric",
                  })
                : undefined
            }
          />
        </div>
      </div>
      )}
      {historyPdfTarget && (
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
            ref={historyPaperRef}
            clinicName={clinicSettings?.name}
            branchName={clinicSettings?.branchName}
            clinicPhone={clinicSettings?.phone}
            clinicAddress={clinicSettings?.branchAddress}
            operatingHours={clinicSettings?.operatingHours}
            clinicRegNo={clinicSettings?.registrationNumber}
            doctorName={historyPdfTarget.doctorName}
            doctorQualification={historyPdfTarget.doctorQualification}
            doctorRegNo={historyPdfTarget.doctorRegNo}
            logoUrl={clinicSettings?.logoUrl || "/logo.png"}
            patientName={historyPdfTarget.patientName}
            patientAge={historyPdfTarget.patientAge}
            patientGender={historyPdfTarget.patientGender}
            patientId={historyPdfTarget.patientNumber}
            dateLabel={historyPdfTarget.date}
            diagnosis={historyPdfTarget.diagnosis}
            items={historyPdfTarget.items}
            labTests={historyPdfTarget.labTests.map((t) => ({ name: t.name }))}
            instructions={historyPdfTarget.instructions}
            followUpDate={historyPdfTarget.followUpDate || undefined}
          />
        </div>
      )}
    </div>
  );
}
