"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertTriangle, ExternalLink, FileCheck2, ShieldAlert, ShieldCheck, UserCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/ui/PageHeader";
import { Panel } from "@/components/ui/Panel";
import { useAppStore } from "@/lib/store";
import {
  publishPrivacyNotice,
  recordPatientConsent,
  resolvePatientRightsRequest,
  submitPatientRightsRequest,
  upsertRetentionPolicy,
  withdrawPatientConsent,
  type ConsentTypeValue,
  type RightsRequestTypeValue,
} from "@/app/actions/privacy";

type Props = {
  initialData: Awaited<ReturnType<typeof import("@/app/actions/privacy").getPrivacyCenterData>>;
  patients: { dbId: string; id: string; name: string }[];
  grievanceOfficer: { name: string; email: string; phone: string };
};

export function PrivacyCenterClient({
  initialData,
  patients,
  grievanceOfficer,
}: Props) {
  const { notify } = useAppStore();
  const router = useRouter();
  const [tab, setTab] = useState<"notices" | "consents" | "rights" | "retention">("notices");

  // Notice state
  const [noticeVersion, setNoticeVersion] = useState("v1.0-DRAFT");
  const [noticeTitle, setNoticeTitle] = useState("Patient Privacy Notice (Maharashtra Clinic Care)");
  const [noticeSummary, setNoticeSummary] = useState(
    "Explains patient data collected for clinical care, prescriptions, diagnostics, billing, retention, and DPDP rights."
  );
  const [noticeContent, setNoticeContent] = useState(
    "## Patient Privacy Notice (DRAFT)\n- Data Categories: Identity, Contact, Clinical History, Prescriptions, Diagnostic Reports, Billing.\n- Purpose: Healthcare consultation, continuity of care, diagnostic orders, pharmacy dispensing, invoicing.\n- Third-Party Processors: Hosting & Supabase database/storage (no ad-tech or AI training).\n- Grievance Officer: PENDING CLINIC INPUT."
  );

  // Consent state
  const [consentPatientId, setConsentPatientId] = useState("");
  const [consentType, setConsentType] = useState<ConsentTypeValue>("WHATSAPP_COMMUNICATION");
  const [consentStatus, setConsentStatus] = useState<"GRANTED" | "DECLINED">("GRANTED");
  const [guardianName, setGuardianName] = useState("");
  const [evidenceNote, setEvidenceNote] = useState("");

  // Rights state
  const [rightsPatientId, setRightsPatientId] = useState("");
  const [rightsType, setRightsType] = useState<RightsRequestTypeValue>("ACCESS");
  const [requestedBy, setRequestedBy] = useState("");
  const [rightsDesc, setRightsDesc] = useState("");

  return (
    <div className="page-stack">
      <PageHeader
        title="Privacy, Consents &amp; Patient Rights"
        description="DPDP Act 2023 / IT (SPDI) Rules transition governance — versioned notices, unbundled consents, grievance redressal &amp; clinic-approved retention."
      />

      {initialData.migrationRequired && (
        <Panel style={{ borderColor: "#f59e0b", background: "#fffbeb" }}>
          <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
            <AlertTriangle size={20} style={{ color: "#b45309" }} />
            <div>
              <strong style={{ color: "#92400e", display: "block" }}>
                Database Migration Pending Review (COMPLIANCE_DB_MIGRATED is disabled)
              </strong>
              <small style={{ color: "#78350f" }}>
                New privacy tables (`PrivacyNotice`, `ConsentRecord`, `PatientRightsRequest`,
                `RetentionPolicy`) are safely gated until Migrations 0001 &amp; 0002 are reviewed,
                applied on Supabase PostgreSQL, and enabled.
              </small>
            </div>
          </div>
        </Panel>
      )}

      <div className="filter-chips">
        {[
          { key: "notices", label: "Privacy Notices" },
          { key: "consents", label: `Consents (${initialData.consents.length})` },
          { key: "rights", label: `Rights & Grievances (${initialData.rightsRequests.length})` },
          { key: "retention", label: "Retention Policies" },
        ].map((item) => (
          <button
            key={item.key}
            className={`chip ${tab === item.key ? "chip-active" : ""}`}
            onClick={() => setTab(item.key as any)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === "notices" && (
        <div className="settings-layout">
          <Panel>
            <div className="panel-heading">
              <div>
                <span className="panel-kicker">GRIEVANCE OFFICER (DPDP)</span>
                <h3>Designated Contact Details</h3>
              </div>
            </div>
            <div className="settings-data-grid">
              <span><small>Name</small><strong>{grievanceOfficer.name}</strong></span>
              <span><small>Email</small><strong>{grievanceOfficer.email}</strong></span>
              <span><small>Phone</small><strong>{grievanceOfficer.phone}</strong></span>
            </div>
            <p style={{ fontSize: "0.82rem", color: "var(--muted)", marginTop: "8px" }}>
              Update these fields under Settings -&gt; Clinic Profile after clinic owner &amp; legal approval.
            </p>
            <div style={{ marginTop: "10px" }}>
              <Link href="/privacy-policy" className="button button-secondary button-sm">
                <ExternalLink size={14} /> View Public Privacy Policy Page
              </Link>
            </div>
          </Panel>

          <Panel>
            <div className="panel-heading">
              <div>
                <span className="panel-kicker">VERSIONED PRIVACY NOTICE</span>
                <h3>Publish Clinic Privacy Notice</h3>
              </div>
            </div>
            <div className="drawer-form">
              <div className="form-grid">
                <label>
                  Version
                  <input value={noticeVersion} onChange={(e) => setNoticeVersion(e.target.value)} />
                </label>
                <label>
                  Title
                  <input value={noticeTitle} onChange={(e) => setNoticeTitle(e.target.value)} />
                </label>
              </div>
              <label>
                Summary
                <textarea rows={2} value={noticeSummary} onChange={(e) => setNoticeSummary(e.target.value)} />
              </label>
              <label>
                Notice Content (Markdown)
                <textarea rows={6} value={noticeContent} onChange={(e) => setNoticeContent(e.target.value)} />
              </label>
              <button
                className="button button-primary"
                onClick={async () => {
                  const res = await publishPrivacyNotice({
                    version: noticeVersion,
                    title: noticeTitle,
                    language: "en",
                    summary: noticeSummary,
                    contentMarkdown: noticeContent,
                    activate: true,
                  });
                  if (res.success) {
                    notify("Privacy notice version published.");
                    router.refresh();
                  } else {
                    notify(res.error || "Could not publish privacy notice.");
                  }
                }}
              >
                <FileCheck2 size={16} /> Publish Active Notice
              </button>
            </div>
          </Panel>
        </div>
      )}

      {tab === "consents" && (
        <Panel>
          <div className="panel-heading">
            <div>
              <span className="panel-kicker">UNBUNDLED CONSENT LEDGER</span>
              <h3>Record or Withdraw Granular Patient Consent</h3>
            </div>
          </div>
          <div className="drawer-form" style={{ marginBottom: "1.5rem" }}>
            <div className="form-grid">
              <label>
                Patient
                <select value={consentPatientId} onChange={(e) => setConsentPatientId(e.target.value)}>
                  <option value="">-- Select patient --</option>
                  {patients.map((p) => (
                    <option key={p.dbId} value={p.dbId}>{p.name} ({p.id})</option>
                  ))}
                </select>
              </label>
              <label>
                Consent Purpose
                <select value={consentType} onChange={(e) => setConsentType(e.target.value as ConsentTypeValue)}>
                  <option value="DATA_PROCESSING">Personal Data Processing Notice</option>
                  <option value="MEDICAL_TREATMENT">Medical Treatment &amp; EMR Care</option>
                  <option value="WHATSAPP_COMMUNICATION">Optional WhatsApp Reminders</option>
                  <option value="SMS_COMMUNICATION">Optional SMS Reminders</option>
                </select>
              </label>
              <label>
                Decision
                <select value={consentStatus} onChange={(e) => setConsentStatus(e.target.value as any)}>
                  <option value="GRANTED">GRANTED</option>
                  <option value="DECLINED">DECLINED</option>
                </select>
              </label>
            </div>
            <div className="form-grid">
              <label>
                Guardian Name (if minor)
                <input value={guardianName} onChange={(e) => setGuardianName(e.target.value)} />
              </label>
              <label>
                Evidence Note
                <input value={evidenceNote} onChange={(e) => setEvidenceNote(e.target.value)} placeholder="e.g. Signed intake card / verbal in-clinic confirmation" />
              </label>
            </div>
            <button
              className="button button-primary"
              onClick={async () => {
                const res = await recordPatientConsent({
                  patientId: consentPatientId,
                  consentType,
                  status: consentStatus,
                  guardianName: guardianName || undefined,
                  evidenceNote: evidenceNote || undefined,
                });
                notify(res.success ? (res.message || "Consent logged.") : (res.error || "Failed."));
                if (res.success) router.refresh();
              }}
            >
              <UserCheck size={16} /> Record Consent Decision
            </button>
          </div>

          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Patient</th>
                  <th>Purpose</th>
                  <th>Notice Version</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {initialData.consents.map((c) => (
                  <tr key={c.id}>
                    <td><strong>{c.patientName}</strong><br /><small>{c.patientNumber}</small></td>
                    <td>{c.consentType}</td>
                    <td>{c.noticeVersion}</td>
                    <td><span className="badge badge-neutral">{c.status}</span></td>
                    <td>
                      {c.status === "GRANTED" && (
                        <button
                          className="button button-secondary button-sm"
                          onClick={async () => {
                            const res = await withdrawPatientConsent(c.id, "Withdrawn at clinic desk");
                            notify(res.success ? "Consent withdrawn." : (res.error || "Failed."));
                            if (res.success) router.refresh();
                          }}
                        >
                          Withdraw
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {initialData.consents.length === 0 && (
                  <tr><td colSpan={5} style={{ textAlign: "center", padding: "1.5rem", color: "var(--muted)" }}>No ConsentRecord rows stored yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      {tab === "rights" && (
        <Panel>
          <div className="panel-heading">
            <div>
              <span className="panel-kicker">DATA PRINCIPAL RIGHTS &amp; GRIEVANCES</span>
              <h3>Access, Correction, Retention-Gated Erasure &amp; Grievances</h3>
            </div>
          </div>
          <div className="drawer-form" style={{ marginBottom: "1.5rem" }}>
            <div className="form-grid">
              <label>
                Patient
                <select value={rightsPatientId} onChange={(e) => setRightsPatientId(e.target.value)}>
                  <option value="">-- Select patient --</option>
                  {patients.map((p) => (
                    <option key={p.dbId} value={p.dbId}>{p.name} ({p.id})</option>
                  ))}
                </select>
              </label>
              <label>
                Request Type
                <select value={rightsType} onChange={(e) => setRightsType(e.target.value as RightsRequestTypeValue)}>
                  <option value="ACCESS">Access Summary</option>
                  <option value="CORRECTION">Data Correction</option>
                  <option value="ERASURE">Erasure (Retention Checked)</option>
                  <option value="WITHDRAWAL">Consent Withdrawal</option>
                  <option value="GRIEVANCE">Grievance Submission</option>
                </select>
              </label>
              <label>
                Requested By
                <input value={requestedBy} onChange={(e) => setRequestedBy(e.target.value)} placeholder="Patient / Guardian name" />
              </label>
            </div>
            <label>
              Request Details
              <textarea rows={2} value={rightsDesc} onChange={(e) => setRightsDesc(e.target.value)} />
            </label>
            <button
              className="button button-primary"
              onClick={async () => {
                const res = await submitPatientRightsRequest({
                  patientId: rightsPatientId,
                  requestType: rightsType,
                  requestedBy,
                  description: rightsDesc,
                });
                notify(res.success ? "Rights request logged." : (res.error || "Failed."));
                if (res.success) {
                  setRightsDesc("");
                  router.refresh();
                }
              }}
            >
              <ShieldAlert size={16} /> Submit Request
            </button>
          </div>

          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Patient</th>
                  <th>Type</th>
                  <th>Status</th>
                  <th>Description</th>
                  <th>Resolution</th>
                </tr>
              </thead>
              <tbody>
                {initialData.rightsRequests.map((r) => (
                  <tr key={r.id}>
                    <td><strong>{r.patientName}</strong><br /><small>{r.patientNumber}</small></td>
                    <td>{r.requestType}</td>
                    <td><span className="badge badge-neutral">{r.status}</span></td>
                    <td>{r.description}</td>
                    <td>
                      {r.status === "SUBMITTED" || r.status === "IN_REVIEW" ? (
                        <div style={{ display: "flex", gap: "6px" }}>
                          <button
                            className="button button-secondary button-sm"
                            onClick={async () => {
                              const res = await resolvePatientRightsRequest({
                                requestId: r.id,
                                status: r.requestType === "ERASURE" ? "REJECTED_RETENTION_REQUIRED" : "FULFILLED",
                                retentionCheckNote:
                                  r.requestType === "ERASURE"
                                    ? "Clinical/billing records preserved under clinic retention schedule."
                                    : "Reviewed and actioned per clinic SOP.",
                                resolutionSummary:
                                  r.requestType === "ERASURE"
                                    ? "Marketing consents stopped; mandatory medical/tax records retained."
                                    : "Request fulfilled.",
                              });
                              notify(res.success ? "Request updated." : (res.error || "Failed."));
                              if (res.success) router.refresh();
                            }}
                          >
                            {r.requestType === "ERASURE" ? "Hold (Retention Required)" : "Mark Fulfilled"}
                          </button>
                        </div>
                      ) : (
                        <small>{r.resolutionSummary || r.retentionCheckNote}</small>
                      )}
                    </td>
                  </tr>
                ))}
                {initialData.rightsRequests.length === 0 && (
                  <tr><td colSpan={5} style={{ textAlign: "center", padding: "1.5rem", color: "var(--muted)" }}>No rights or grievance requests submitted yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      {tab === "retention" && (
        <Panel>
          <div className="panel-heading">
            <div>
              <span className="panel-kicker">CONFIGURABLE RETENTION SCHEDULE</span>
              <h3>Clinic-Approved Data Retention Categories</h3>
            </div>
          </div>
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Record Category</th>
                  <th>Configured Retention</th>
                  <th>Legal / Clinical Basis Note</th>
                  <th>Clinic Approval</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {initialData.retentionPolicies.map((p) => (
                  <tr key={p.recordCategory}>
                    <td><strong>{p.recordCategory}</strong></td>
                    <td>{p.retentionPeriodLabel}</td>
                    <td>{p.legalBasisNote}</td>
                    <td>
                      <span className={`badge ${p.approvedByClinic ? "badge-success" : "badge-amber"}`}>
                        {p.approvedByClinic ? "Approved" : "Pending Clinic Approval"}
                      </span>
                    </td>
                    <td>
                      <button
                        className="button button-secondary button-sm"
                        onClick={async () => {
                          const res = await upsertRetentionPolicy({
                            recordCategory: p.recordCategory,
                            retentionPeriodLabel: p.retentionPeriodLabel,
                            retentionDays: p.retentionDays,
                            legalBasisNote: p.legalBasisNote,
                            approvedByClinic: !p.approvedByClinic,
                          });
                          notify(res.success ? "Retention status updated." : (res.error || "Failed."));
                          if (res.success) router.refresh();
                        }}
                      >
                        <ShieldCheck size={14} /> {p.approvedByClinic ? "Revoke Approval" : "Approve Schedule"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
    </div>
  );
}
