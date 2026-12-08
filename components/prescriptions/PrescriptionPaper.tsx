"use client";

import { forwardRef } from "react";
import { FlaskConical } from "lucide-react";

export type PrescriptionPaperItem = {
  medicine: string;
  potency: string;
  dosage: string;
};

export type PrescriptionPaperLabTest = {
  name: string;
  category?: string;
  notes?: string;
};

export type PrescriptionPaperProps = {
  clinicName?: string;
  branchName?: string;
  clinicPhone?: string;
  clinicAddress?: string;
  operatingHours?: string;
  clinicRegNo?: string;
  doctorName?: string;
  doctorQualification?: string;
  doctorRegNo?: string;
  logoUrl?: string;
  patientName?: string;
  patientAge?: number;
  patientGender?: string;
  patientId?: string;
  dateLabel: string;
  diagnosis?: string;
  items: PrescriptionPaperItem[];
  labTests?: PrescriptionPaperLabTest[];
  instructions?: string;
  followUpDate?: string;
};

/**
 * Clinic prescription letterhead rendered strictly from verified database clinic &
 * doctor settings (never hardcoded registration numbers or credentials).
 */
export const PrescriptionPaper = forwardRef<HTMLElement, PrescriptionPaperProps>(
  function PrescriptionPaper(
    {
      clinicName,
      branchName,
      clinicPhone,
      clinicAddress,
      operatingHours,
      clinicRegNo,
      doctorName,
      doctorQualification,
      doctorRegNo,
      logoUrl = "/logo.png",
      patientName,
      patientAge,
      patientGender,
      patientId,
      dateLabel,
      diagnosis,
      items,
      labTests = [],
      instructions,
      followUpDate,
    },
    ref
  ) {
    const resolvedClinic = clinicName?.trim() || "Clinic Name (PENDING CLINIC INPUT)";
    const displayClinicHeading = /bhagaw?ati/i.test(resolvedClinic)
      ? "भगवती क्लिनिक"
      : resolvedClinic;
    const resolvedBranch = branchName?.trim();
    const resolvedDoctor = doctorName?.trim() || "Registered Practitioner (PENDING CLINIC INPUT)";
    const resolvedReg = doctorRegNo?.trim() || "PENDING CLINIC INPUT";
    const resolvedQual = doctorQualification?.trim();

    return (
      <article className="prescription-paper" ref={ref}>
        <header>
          <div className="brand-lockup">
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <img
                src={logoUrl || "/logo.png"}
                alt="Clinic Logo"
                crossOrigin="anonymous"
                style={{ width: 44, height: 44, objectFit: "contain" }}
              />
              <div>
                <h2
                  style={{
                    fontSize: "1.4rem",
                    fontWeight: 800,
                    margin: 0,
                    color: "#1e293b",
                  }}
                >
                  {displayClinicHeading}
                </h2>
                <p
                  style={{
                    margin: 0,
                    fontSize: "0.8rem",
                    color: "#64748b",
                    fontWeight: 600,
                  }}
                >
                  होमियोपॅथीक व अ‍ॅलोपॅथीक ॲडव्हान्स केअर सेंटर
                </p>
                {(resolvedBranch || clinicPhone || clinicRegNo) && (
                  <p
                    style={{
                      margin: "2px 0 0",
                      fontSize: "0.74rem",
                      color: "#64748b",
                      fontWeight: 500,
                    }}
                  >
                    {[
                      resolvedBranch,
                      clinicPhone,
                      clinicRegNo ? `Clinic Reg: ${clinicRegNo}` : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                )}
              </div>
            </div>
          </div>
          <div className="doctor-meta" style={{ textAlign: "right" }}>
            <strong
              style={{
                fontSize: "1.05rem",
                color: "#0f172a",
                display: "block",
              }}
            >
              {resolvedDoctor}
            </strong>
            {resolvedQual && (
              <small
                style={{ display: "block", color: "#475569", fontSize: "0.78rem" }}
              >
                {resolvedQual}
              </small>
            )}
            <small
              style={{
                display: "block",
                color: "#0284c7",
                fontWeight: 600,
                fontSize: "0.78rem",
              }}
            >
              रेजि. नं. {resolvedReg}
            </small>
          </div>
        </header>

        <div
          className="patient-strip"
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 1fr 1fr",
            gap: "8px",
            padding: "8px 12px",
            background: "#f8fafc",
            borderRadius: "6px",
            fontSize: "0.82rem",
            margin: "12px 0",
          }}
        >
          <div>
            <strong>रुग्णाचे नाव:</strong> {patientName || "—"}
          </div>
          <div>
            <strong>वय / लिंग:</strong>{" "}
            {patientName ? `${patientAge ?? 0} Y / ${patientGender || "—"}` : "—"}
          </div>
          <div>
            <strong>दिनांक:</strong> {dateLabel}
          </div>
          <div>
            <strong>रुग्ण आयडी:</strong> {patientId || "—"}
          </div>
          <div>
            <strong>निदान (Diagnosis):</strong> {diagnosis || "—"}
          </div>
          {followUpDate && (
            <div>
              <strong>पुढील तपासणी:</strong> {followUpDate}
            </div>
          )}
        </div>

        <section className="rx-body" style={{ minHeight: 200 }}>
          <div
            className="rx-symbol"
            style={{
              fontSize: "1.5rem",
              fontWeight: 800,
              color: "#0284c7",
              marginBottom: 8,
            }}
          >
            Rx
          </div>
          <table
            style={{
              width: "100%",
              borderCollapse: "collapse",
              fontSize: "0.85rem",
            }}
          >
            <thead>
              <tr
                style={{
                  borderBottom: "1px solid #e2e8f0",
                  textAlign: "left",
                  color: "#64748b",
                }}
              >
                <th style={{ padding: "6px 0" }}>औषध (Medicine)</th>
                <th style={{ padding: "6px 0" }}>पोटन्सी</th>
                <th style={{ padding: "6px 0" }}>मात्रा (Dosage)</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item, idx) => (
                <tr key={idx} style={{ borderBottom: "1px solid #f1f5f9" }}>
                  <td style={{ padding: "8px 0", fontWeight: 600 }}>
                    {item.medicine}
                  </td>
                  <td style={{ padding: "8px 0" }}>{item.potency}</td>
                  <td style={{ padding: "8px 0" }}>{item.dosage}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {labTests.length > 0 && (
            <div
              style={{
                marginTop: 20,
                paddingTop: 12,
                borderTop: "1px dashed #cbd5e1",
              }}
            >
              <div
                style={{
                  fontSize: "0.85rem",
                  fontWeight: 700,
                  color: "#0284c7",
                  marginBottom: 6,
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                <FlaskConical size={14} /> Prescribed Diagnostic Tests (लॅब चाचण्या)
              </div>
              <ul
                style={{
                  margin: 0,
                  paddingLeft: 18,
                  fontSize: "0.82rem",
                  color: "#334155",
                }}
              >
                {labTests.map((t, i) => (
                  <li key={i} style={{ marginBottom: 4 }}>
                    <strong>{t.name}</strong>
                    {t.category ? ` (${t.category})` : ""}
                    {t.notes && (
                      <span style={{ color: "#d97706" }}> — {t.notes}</span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {instructions && (
            <div
              style={{
                marginTop: 20,
                fontSize: "0.8rem",
                color: "#475569",
                background: "#f8fafc",
                padding: 10,
                borderRadius: 6,
              }}
            >
              <strong>सूचना (Instructions):</strong> {instructions}
            </div>
          )}
        </section>

        <footer
          style={{
            marginTop: 30,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-end",
            borderTop: "1px solid #e2e8f0",
            paddingTop: 12,
          }}
        >
          <div style={{ fontSize: "0.75rem", color: "#64748b" }}>
            <div>
              <strong>तपासणी वेळ:</strong>{" "}
              {operatingHours?.trim() || "Configure in Clinic Settings"}
            </div>
            <div>
              <strong>पत्ता:</strong>{" "}
              {clinicAddress?.trim() || "Configure in Clinic Settings"}
            </div>
          </div>
          <div style={{ textAlign: "center" }}>
            <div style={{ height: 40 }} />
            <div
              style={{
                borderTop: "1px solid #64748b",
                width: 160,
                paddingTop: 4,
                fontSize: "0.78rem",
                fontWeight: 600,
              }}
            >
              डॉक्टरांची स्वाक्षरी ({resolvedDoctor})
            </div>
          </div>
        </footer>
      </article>
    );
  }
);
