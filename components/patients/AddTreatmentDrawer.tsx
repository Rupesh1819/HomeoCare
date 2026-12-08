"use client";

import { X, Activity, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { useAppStore } from "@/lib/store";
import { addTreatment } from "@/app/actions/patients";

type AddTreatmentDrawerProps = {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  patientId: string;
  patientName: string;
};

type MedRow = {
  medicine: string;
  potency: string;
  dosage: string;
  duration: string;
};

const EMPTY_MED: MedRow = {
  medicine: "",
  potency: "30 CH",
  dosage: "",
  duration: "",
};

export function AddTreatmentDrawer({
  isOpen,
  onClose,
  onSuccess,
  patientId,
  patientName,
}: AddTreatmentDrawerProps) {
  const { notify } = useAppStore();
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [symptoms, setSymptoms] = useState("");
  const [diagnosis, setDiagnosis] = useState("");
  const [medicines, setMedicines] = useState<MedRow[]>([{ ...EMPTY_MED }]);
  const [doctorNotes, setDoctorNotes] = useState("");

  if (!isOpen) return null;

  const updateMed = (index: number, field: keyof MedRow, value: string) => {
    setMedicines((prev) =>
      prev.map((m, i) => (i === index ? { ...m, [field]: value } : m))
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validMeds = medicines.filter((m) => m.medicine.trim().length > 0);
    if (validMeds.length === 0) {
      notify("Please enter at least one medicine.");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await addTreatment(patientId, {
        symptoms,
        diagnosis,
        medicines: validMeds,
        doctorNotes,
      });

      if (res.success) {
        notify(
          `Treatment added with ${validMeds.length} medicine${validMeds.length > 1 ? "s" : ""}.`
        );
        setSymptoms("");
        setDiagnosis("");
        setMedicines([{ ...EMPTY_MED }]);
        setDoctorNotes("");
        onSuccess();
        onClose();
      } else {
        notify("Failed to add treatment.");
      }
    } catch (err: any) {
      notify(`Error: ${err.message || err}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="drawer-layer">
      <div className="drawer-scrim" onClick={onClose} />
      <div className="drawer">
        <div className="drawer-header">
          <div>
            <h2>Add Clinical Treatment</h2>
            <p style={{ color: "var(--muted)", fontSize: "12px", marginTop: "4px" }}>
              Patient: {patientName}
            </p>
          </div>
          <button className="icon-button" onClick={onClose} disabled={isSubmitting}>
            <X size={20} />
          </button>
        </div>

        <div className="drawer-body">
          <form id="add-treatment-form" className="form-layout" onSubmit={handleSubmit}>
            <div className="form-section">
              <h4
                style={{
                  fontSize: "12px",
                  textTransform: "uppercase",
                  color: "var(--muted)",
                  marginBottom: "12px",
                  letterSpacing: "0.5px",
                }}
              >
                Clinical Assessment
              </h4>

              <div className="form-group" style={{ gridColumn: "1 / -1" }}>
                <label>Presenting Symptoms *</label>
                <div className="input-with-icon">
                  <Activity size={16} style={{ alignSelf: "flex-start", marginTop: "12px" }} />
                  <textarea
                    required
                    value={symptoms}
                    onChange={(e) => setSymptoms(e.target.value)}
                    placeholder="e.g. Chronic headache, fatigue, joint pain..."
                    style={{ minHeight: "80px" }}
                  />
                </div>
              </div>

              <div className="form-group" style={{ gridColumn: "1 / -1" }}>
                <label>Diagnosis *</label>
                <input
                  type="text"
                  required
                  value={diagnosis}
                  onChange={(e) => setDiagnosis(e.target.value)}
                  placeholder="e.g. Migraine, Rheumatoid Arthritis..."
                />
              </div>
            </div>

            <div className="form-section" style={{ marginTop: "24px" }}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: "12px",
                }}
              >
                <h4
                  style={{
                    fontSize: "12px",
                    textTransform: "uppercase",
                    color: "var(--muted)",
                    margin: 0,
                    letterSpacing: "0.5px",
                  }}
                >
                  Prescription ({medicines.length})
                </h4>
                <button
                  type="button"
                  className="button button-secondary button-sm"
                  onClick={() => setMedicines((prev) => [...prev, { ...EMPTY_MED }])}
                >
                  <Plus size={14} /> Add medicine
                </button>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                {medicines.map((med, idx) => (
                  <div
                    key={idx}
                    style={{
                      padding: "12px",
                      border: "1px solid var(--line)",
                      borderRadius: "8px",
                      background: "var(--surface-soft)",
                      display: "flex",
                      flexDirection: "column",
                      gap: "10px",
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
                        MEDICINE #{idx + 1}
                      </small>
                      {medicines.length > 1 && (
                        <button
                          type="button"
                          className="icon-button"
                          onClick={() =>
                            setMedicines((prev) => prev.filter((_, i) => i !== idx))
                          }
                          style={{ color: "var(--danger)" }}
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>

                    <div className="form-group">
                      <label>Medicine prescribed *</label>
                      <input
                        type="text"
                        required
                        value={med.medicine}
                        onChange={(e) => updateMed(idx, "medicine", e.target.value)}
                        placeholder="e.g. Belladonna, Rhus Tox..."
                      />
                    </div>

                    <div className="form-grid">
                      <div className="form-group">
                        <label>Potency</label>
                        <select
                          value={med.potency}
                          onChange={(e) => updateMed(idx, "potency", e.target.value)}
                        >
                          <option value="6 CH">6 CH</option>
                          <option value="30 CH">30 CH</option>
                          <option value="200 CH">200 CH</option>
                          <option value="1M">1M</option>
                          <option value="10M">10M</option>
                          <option value="Q (Mother Tincture)">Q (Mother Tincture)</option>
                          <option value="3X">3X</option>
                          <option value="6X">6X</option>
                        </select>
                      </div>

                      <div className="form-group">
                        <label>Dosage *</label>
                        <input
                          type="text"
                          required
                          value={med.dosage}
                          onChange={(e) => updateMed(idx, "dosage", e.target.value)}
                          placeholder="e.g. 4 pills TDS"
                        />
                      </div>
                    </div>

                    <div className="form-group">
                      <label>Duration</label>
                      <input
                        type="text"
                        value={med.duration}
                        onChange={(e) => updateMed(idx, "duration", e.target.value)}
                        placeholder="e.g. 15 days, 1 month"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="form-section" style={{ marginTop: "24px" }}>
              <div className="form-group" style={{ gridColumn: "1 / -1" }}>
                <label>Doctor&apos;s Private Notes</label>
                <textarea
                  value={doctorNotes}
                  onChange={(e) => setDoctorNotes(e.target.value)}
                  placeholder="Internal notes not printed on prescription..."
                  style={{ minHeight: "60px" }}
                />
              </div>
            </div>
          </form>
        </div>

        <div className="drawer-footer">
          <button
            className="button button-secondary"
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
          >
            Cancel
          </button>
          <button
            className="button button-primary"
            type="submit"
            form="add-treatment-form"
            disabled={isSubmitting}
          >
            {isSubmitting ? "Saving..." : "Save treatment"}
          </button>
        </div>
      </div>
    </div>
  );
}
