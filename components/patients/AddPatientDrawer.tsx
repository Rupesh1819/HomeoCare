"use client";

import { Check, ChevronRight, ShieldCheck, X } from "lucide-react";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useAppStore } from "@/lib/store";
import { createPatient } from "@/app/actions/patients";

export function AddPatientDrawer() {
  const { setAddingPatient, notify } = useAppStore();
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [saving, setSaving] = useState(false);
  const [data, setData] = useState({
    firstName: "",
    lastName: "",
    gender: "Female",
    dob: "",
    mobile: "",
    email: "",
    address: "",
    city: "Pune",
    state: "Maharashtra",
    postalCode: "",
    country: "India",
    complaint: "",
    symptoms: "",
    disease: "",
    allergies: "",
    previousTreatments: "",
    bp: "",
    heartRate: "",
    weight: "",
    temperature: "",
    emergencyName: "",
    emergencyRelation: "",
    emergencyMobile: "",
  });
  const [dataProcessingConsent, setDataProcessingConsent] = useState(false);
  const [treatmentConsent, setTreatmentConsent] = useState(false);
  const [whatsappConsent, setWhatsappConsent] = useState(false);
  const [smsConsent, setSmsConsent] = useState(false);
  const [guardianName, setGuardianName] = useState("");
  const [guardianRelation, setGuardianRelation] = useState("");

  const update = (key: keyof typeof data, value: string) =>
    setData((current) => ({ ...current, [key]: value }));

  const onClose = () => setAddingPatient(false);

  const save = async () => {
    if (!data.firstName || !data.lastName) {
      notify("Please enter at least first and last name.");
      return;
    }
    if (!data.mobile) {
      notify("Please enter a mobile number.");
      return;
    }

    if (!dataProcessingConsent) {
      notify("Please confirm patient Privacy Notice acknowledgment before registering.");
      return;
    }
    if (!treatmentConsent) {
      notify("Please confirm separate consent for medical consultation & digital record keeping.");
      return;
    }

    setSaving(true);
    try {
      const genderMap: Record<string, string> = {
        Male: "MALE",
        Female: "FEMALE",
        Other: "OTHER",
      };

      const fullAddress = [data.address.trim(), data.postalCode.trim()]
        .filter(Boolean)
        .join(" - ");

      const bpVal = data.bp.trim();
      const heartRateVal = data.heartRate.trim() ? Number(data.heartRate.trim()) : null;
      const weightVal = data.weight.trim() ? Number(data.weight.trim()) : null;
      const tempVal = data.temperature.trim() ? Number(data.temperature.trim()) : null;

      if (
        (heartRateVal !== null && Number.isNaN(heartRateVal)) ||
        (weightVal !== null && Number.isNaN(weightVal)) ||
        (tempVal !== null && Number.isNaN(tempVal))
      ) {
        notify("Vitals numeric values must be valid numbers.");
        setSaving(false);
        return;
      }

      const hasVitals =
        Boolean(bpVal) || heartRateVal !== null || weightVal !== null || tempVal !== null;

      await createPatient({
        firstName: data.firstName,
        lastName: data.lastName,
        gender: genderMap[data.gender] || "OTHER",
        mobile: data.mobile,
        email: data.email || undefined,
        dateOfBirth: data.dob || undefined,
        chiefComplaint: data.complaint || undefined,
        symptoms: data.symptoms || undefined,
        disease: data.disease || undefined,
        address: fullAddress || undefined,
        city: data.city || undefined,
        state: data.state || undefined,
        country: data.country || "India",
        allergyHistory: data.allergies || undefined,
        previousTreatments: data.previousTreatments || undefined,
        emergencyName: data.emergencyName || undefined,
        emergencyRelation: data.emergencyRelation || undefined,
        emergencyMobile: data.emergencyMobile || undefined,
        vitals: hasVitals
          ? {
              bp: bpVal || undefined,
              heartRate: heartRateVal !== null ? Math.round(heartRateVal) : null,
              weight: weightVal,
              temperature: tempVal,
            }
          : undefined,
        consents: {
          dataProcessing: dataProcessingConsent,
          medicalTreatment: treatmentConsent,
          whatsappOptIn: whatsappConsent,
          smsOptIn: smsConsent,
          guardianName: guardianName || undefined,
          guardianRelation: guardianRelation || undefined,
        },
      });

      notify(`${data.firstName} ${data.lastName} was registered successfully.`);
      setAddingPatient(false);
      router.refresh();
    } catch (err: any) {
      notify(`Registration failed: ${err.message || "Unknown error"}`);
    } finally {
      setSaving(false);
    }
  };

  const stepFields = [
    <div className="drawer-form" key="personal">
      <div className="form-grid">
        <label>
          First name
          <input
            value={data.firstName}
            onChange={(e) => update("firstName", e.target.value)}
            autoFocus
          />
        </label>
        <label>
          Last name
          <input
            value={data.lastName}
            onChange={(e) => update("lastName", e.target.value)}
          />
        </label>
      </div>
      <label>
        Gender
        <div className="gender-options">
          {["Male", "Female", "Other"].map((item) => (
            <button
              type="button"
              className={data.gender === item ? "active" : ""}
              onClick={() => update("gender", item)}
              key={item}
            >
              {item}
            </button>
          ))}
        </div>
      </label>
      <div className="form-grid">
        <label>
          Date of birth
          <input
            type="date"
            value={data.dob}
            onChange={(e) => update("dob", e.target.value)}
          />
        </label>
        <label>
          Mobile number
          <input
            value={data.mobile}
            onChange={(e) => update("mobile", e.target.value)}
            placeholder="+91 98765 43210"
          />
        </label>
      </div>
      <label>
        Email address
        <input
          type="email"
          value={data.email}
          onChange={(e) => update("email", e.target.value)}
          placeholder="patient@example.com"
        />
      </label>
    </div>,
    <div className="drawer-form" key="address">
      <label>
        Address
        <textarea
          value={data.address}
          onChange={(e) => update("address", e.target.value)}
          placeholder="House, street, area"
        />
      </label>
      <div className="form-grid">
        <label>
          City
          <input
            value={data.city}
            onChange={(e) => update("city", e.target.value)}
          />
        </label>
        <label>
          State
          <input
            value={data.state}
            onChange={(e) => update("state", e.target.value)}
          />
        </label>
      </div>
      <div className="form-grid">
        <label>
          Postal code
          <input
            value={data.postalCode}
            onChange={(e) => update("postalCode", e.target.value)}
            placeholder="411001"
          />
        </label>
        <label>
          Country
          <select
            value={data.country}
            onChange={(e) => update("country", e.target.value)}
          >
            <option value="India">India</option>
          </select>
        </label>
      </div>
    </div>,
    <div className="drawer-form" key="medical">
      <label>
        Chief complaint
        <textarea
          value={data.complaint}
          onChange={(e) => update("complaint", e.target.value)}
          placeholder="Primary reason for consultation"
        />
      </label>
      <label>
        Symptoms
        <textarea
          value={data.symptoms}
          onChange={(e) => update("symptoms", e.target.value)}
          placeholder="Symptoms, duration, modalities"
        />
      </label>
      <div className="form-grid">
        <label>
          Known disease
          <input
            value={data.disease}
            onChange={(e) => update("disease", e.target.value)}
          />
        </label>
        <label>
          Allergies
          <input
            value={data.allergies}
            onChange={(e) => update("allergies", e.target.value)}
            placeholder="None known"
          />
        </label>
      </div>
      <label>
        Previous treatments
        <textarea
          value={data.previousTreatments}
          onChange={(e) => update("previousTreatments", e.target.value)}
          placeholder="Medication and prior care"
        />
      </label>
      <div
        style={{
          borderTop: "1px solid var(--line)",
          paddingTop: "12px",
          marginTop: "4px",
          display: "grid",
          gap: "12px",
        }}
      >
        <div>
          <span className="panel-kicker">VITALS</span>
          <p style={{ fontSize: "0.82rem", color: "var(--muted)", marginTop: "2px" }}>
            Latest observations (optional)
          </p>
        </div>
        <div className="form-grid">
          <label>
            Blood Pressure (mmHg)
            <input
              value={data.bp}
              onChange={(e) => update("bp", e.target.value)}
              placeholder="e.g. 120/80"
            />
          </label>
          <label>
            Heart Rate (bpm)
            <input
              type="number"
              value={data.heartRate}
              onChange={(e) => update("heartRate", e.target.value)}
              placeholder="e.g. 75"
            />
          </label>
        </div>
        <div className="form-grid">
          <label>
            Weight (kg)
            <input
              type="number"
              step="0.1"
              value={data.weight}
              onChange={(e) => update("weight", e.target.value)}
              placeholder="e.g. 68.5"
            />
          </label>
          <label>
            Temperature (°F)
            <input
              type="number"
              step="0.1"
              value={data.temperature}
              onChange={(e) => update("temperature", e.target.value)}
              placeholder="e.g. 98.6"
            />
          </label>
        </div>
      </div>
    </div>,
    <div className="drawer-form" key="emergency">
      <label>
        Contact name
        <input
          value={data.emergencyName}
          onChange={(e) => update("emergencyName", e.target.value)}
        />
      </label>
      <div className="form-grid">
        <label>
          Relationship
          <input
            value={data.emergencyRelation}
            onChange={(e) => update("emergencyRelation", e.target.value)}
          />
        </label>
        <label>
          Mobile number
          <input
            value={data.emergencyMobile}
            onChange={(e) => update("emergencyMobile", e.target.value)}
          />
        </label>
      </div>
      <div className="form-grid">
        <label>
          Guardian Name (if minor / unable to consent)
          <input
            value={guardianName}
            onChange={(e) => setGuardianName(e.target.value)}
            placeholder="Optional parent / legal guardian"
          />
        </label>
        <label>
          Guardian Relationship
          <input
            value={guardianRelation}
            onChange={(e) => setGuardianRelation(e.target.value)}
            placeholder="e.g. Father, Mother, Spouse"
          />
        </label>
      </div>
      <div style={{ display: "grid", gap: "8px", marginTop: "8px" }}>
        <div className="consent-card">
          <ShieldCheck size={20} />
          <div>
            <strong>1. Privacy Notice &amp; Personal Data Processing *</strong>
            <p>
              Patient has received and acknowledged the clinic Privacy Notice explaining
              clinical care data use, rights, and grievance redressal.
            </p>
          </div>
          <input
            type="checkbox"
            checked={dataProcessingConsent}
            onChange={(e) => setDataProcessingConsent(e.target.checked)}
          />
        </div>
        <div className="consent-card">
          <ShieldCheck size={20} />
          <div>
            <strong>2. Medical Treatment &amp; Digital Record Keeping *</strong>
            <p>
              Separate consent for maintaining clinical consultation, prescription,
              and diagnostic records in the clinic EMR.
            </p>
          </div>
          <input
            type="checkbox"
            checked={treatmentConsent}
            onChange={(e) => setTreatmentConsent(e.target.checked)}
          />
        </div>
        <div className="consent-card">
          <ShieldCheck size={20} />
          <div>
            <strong>3. Optional WhatsApp Appointment &amp; Follow-Up Reminders</strong>
            <p>
              Optional — patient opts in to appointment/follow-up reminders via WhatsApp
              (can be withdrawn anytime).
            </p>
          </div>
          <input
            type="checkbox"
            checked={whatsappConsent}
            onChange={(e) => setWhatsappConsent(e.target.checked)}
          />
        </div>
        <div className="consent-card">
          <ShieldCheck size={20} />
          <div>
            <strong>4. Optional SMS Clinic Reminders</strong>
            <p>
              Optional — patient opts in to receive clinic reminders via SMS.
            </p>
          </div>
          <input
            type="checkbox"
            checked={smsConsent}
            onChange={(e) => setSmsConsent(e.target.checked)}
          />
        </div>
      </div>
      <div className="registration-summary">
        <span className="panel-kicker">READY TO REGISTER</span>
        <h3>
          {data.firstName || "New"} {data.lastName || "patient"}
        </h3>
        <p>
          {data.mobile || "Mobile not added"} ·{" "}
          {data.disease || "Initial assessment pending"}
        </p>
      </div>
    </div>,
  ];

  return (
    <div className="drawer-layer">
      <button
        className="drawer-scrim"
        aria-label="Close add patient"
        onClick={onClose}
      />
      <aside className="drawer">
        <header className="drawer-header">
          <div>
            <span className="kicker">PATIENT REGISTRATION</span>
            <h2>Add patient</h2>
          </div>
          <button className="icon-button" onClick={onClose}>
            <X size={19} />
          </button>
        </header>
        <div className="stepper">
          {[1, 2, 3, 4].map((item) => (
            <div className={step >= item ? "active" : ""} key={item}>
              <span>
                {step > item ? <Check size={13} /> : item}
              </span>
              <i />
            </div>
          ))}
        </div>
        <div className="drawer-title">
          <span>
            STEP {step} OF 4
          </span>
          <h3>
            {
              [
                "Personal information",
                "Address details",
                "Medical information",
                "Emergency contact",
              ][step - 1]
            }
          </h3>
          <p>
            {
              [
                "Basic identity and communication details.",
                "Patient residence and location.",
                "Clinical context for the first consultation.",
                "Trusted contact and record consent.",
              ][step - 1]
            }
          </p>
        </div>
        <div className="drawer-body">{stepFields[step - 1]}</div>
        <footer className="drawer-footer">
          <button
            className="button button-secondary"
            onClick={step === 1 ? () => setAddingPatient(false) : () => setStep((c) => c - 1)}
          >
            {step === 1 ? "Cancel" : "Back"}
          </button>
          <button
            className="button button-primary"
            onClick={step === 4 ? save : () => setStep((c) => c + 1)}
            disabled={step === 4 && saving}
          >
            {step === 4 ? (saving ? "Saving..." : "Register patient") : "Continue"}
            {!saving && <ChevronRight size={16} />}
          </button>
        </footer>
      </aside>
    </div>
  );
}
