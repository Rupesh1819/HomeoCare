"use client";

import {
  Bell,
  Building2,
  CheckCircle2,
  ChevronRight,
  KeyRound,
  MessageCircleMore,
  Pencil,
  Plus,
  ShieldAlert,
  ShieldCheck,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useRef } from "react";
import { useAppStore } from "@/lib/store";
import { Panel } from "@/components/ui/Panel";
import { Modal } from "@/components/ui/Modal";
import {
  updateClinicSettings,
  updateAdminProfile,
  createBranch,
  updateBranch,
  updateUserNotificationPreferences,
} from "@/app/actions/settings";
import { generateDatabaseBackup } from "@/app/actions/backup";
import { uploadClinicLogo } from "@/app/actions/upload";
import { markAllAsRead } from "@/app/actions/notifications";
import {
  enrollMfaTotp,
  requestPasswordReset,
  unenrollMfaFactor,
  verifyMfaEnrollment,
} from "@/app/actions/auth";

type ClinicSettings = {
  id: string;
  name: string;
  registrationNumber: string;
  gstin: string;
  phone: string;
  email: string;
  logoUrl: string;
  language: string;
  branchName: string;
  branchCity: string;
  branchState: string;
  clinicalAddress?: string;
  operatingHours?: string;
  grievanceOfficerName?: string;
  grievanceOfficerEmail?: string;
  grievanceOfficerPhone?: string;
  sacCode?: string;
};

type AdminProfile = {
  id: string;
  firstName: string;
  lastName: string;
  email?: string;
  mobile: string;
  role?: string;
};

type BranchItem = {
  id: string;
  name: string;
  code: string;
  phone: string;
  email: string;
  address: string;
  city: string;
  state: string;
  postalCode: string;
  isActive: boolean;
};

type IntegrationsInfo = {
  whatsappConfigured: boolean;
  smsConfigured: boolean;
  unreadAlerts: number;
  recentMessages: {
    id: string;
    recipient: string;
    channel: string;
    template: string;
    status: string;
    createdAt: string;
  }[];
};

type BackupItem = {
  id: string;
  type: string;
  status: string;
  storagePath: string;
  sizeKb: number;
  startedAt: string;
};

type AuditLogItem = {
  id: string;
  action: string;
  entity: string;
  user: string;
  timestamp: string;
};

const NAV_SECTIONS = [
  "Clinic profile",
  "Branches",
  "Notifications",
  "WhatsApp & SMS",
  "Language & appearance",
  "Security",
  "Backup & restore",
  "Audit logs",
] as const;

type NavSection = (typeof NAV_SECTIONS)[number];

export function SettingsClient({
  initialSettings,
  initialProfile,
  initialBranches = [],
  integrations,
  initialBackups = [],
  recentAuditLogs = [],
  initialNotifPrefs,
  complianceMigrationPending = true,
  initialMfaStatus,
}: {
  initialSettings: ClinicSettings;
  initialProfile: AdminProfile;
  initialBranches?: BranchItem[];
  integrations?: IntegrationsInfo;
  initialBackups?: BackupItem[];
  recentAuditLogs?: AuditLogItem[];
  initialNotifPrefs?: {
    appointments: boolean;
    followUps: boolean;
    labReports: boolean;
    lowStock: boolean;
  };
  complianceMigrationPending?: boolean;
  initialMfaStatus?: {
    configured: boolean;
    enabled: boolean;
    factors: { id: string; friendlyName: string; status: string }[];
    recommendedForRole: boolean;
  };
}) {
  const { darkMode, toggleTheme, language: storeLanguage, setLanguage, notify } =
    useAppStore();
  const router = useRouter();

  const [activeSection, setActiveSection] = useState<NavSection>("Clinic profile");

  // Clinic Profile State
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);

  // My Profile State
  const [profileEditing, setProfileEditing] = useState(false);
  const [profileSaving, setProfileSaving] = useState(false);
  const [firstName, setFirstName] = useState(initialProfile.firstName);
  const [lastName, setLastName] = useState(initialProfile.lastName);
  const [mobile, setMobile] = useState(initialProfile.mobile);

  // Backup State
  const [isBackingUp, setIsBackingUp] = useState(false);

  // Logo Upload State
  const [logoUploading, setLogoUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Clinic Form State
  const [name, setName] = useState(initialSettings.name);
  const [regNo, setRegNo] = useState(initialSettings.registrationNumber);
  const [gstin, setGstin] = useState(initialSettings.gstin);
  const [phone, setPhone] = useState(initialSettings.phone);
  const [email, setEmail] = useState(initialSettings.email);
  const [lang, setLang] = useState(initialSettings.language);
  const [logoUrl, setLogoUrl] = useState(initialSettings.logoUrl);
  const [clinicalAddress, setClinicalAddress] = useState(
    initialSettings.clinicalAddress || ""
  );
  const [operatingHours, setOperatingHours] = useState(
    initialSettings.operatingHours || ""
  );
  const [grievanceName, setGrievanceName] = useState(
    initialSettings.grievanceOfficerName || ""
  );
  const [grievanceEmail, setGrievanceEmail] = useState(
    initialSettings.grievanceOfficerEmail || ""
  );
  const [grievancePhone, setGrievancePhone] = useState(
    initialSettings.grievanceOfficerPhone || ""
  );
  const [sacCode, setSacCode] = useState(initialSettings.sacCode || "9993");

  // Branch Modal State
  const [branchModalOpen, setBranchModalOpen] = useState(false);
  const [editingBranch, setEditingBranch] = useState<BranchItem | null>(null);
  const [savingBranch, setSavingBranch] = useState(false);

  // Notification toggles (DB persisted)
  const [notifPrefs, setNotifPrefs] = useState(
    initialNotifPrefs || {
      appointments: true,
      followUps: true,
      labReports: true,
      lowStock: true,
    }
  );

  // Security & MFA state
  const [sendingReset, setSendingReset] = useState(false);
  const [mfaSetup, setMfaSetup] = useState<{
    factorId: string;
    qrCode: string;
    secret: string;
  } | null>(null);
  const [mfaVerifyCode, setMfaVerifyCode] = useState("");
  const [mfaBusy, setMfaBusy] = useState(false);

  const isAdmin =
    initialProfile.role === "SUPER_ADMIN" ||
    initialProfile.role === "CLINIC_ADMIN";

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setLogoUploading(true);
    const formData = new FormData();
    formData.append("file", file);

    try {
      const res = await uploadClinicLogo(formData);
      if (res.success && res.url) {
        setLogoUrl(res.url);
        notify("Clinic logo updated successfully.");
        router.refresh();
      } else {
        notify(`Upload failed: ${res.error}`);
      }
    } catch (err: any) {
      notify(`Upload failed: ${err.message || err}`);
    } finally {
      setLogoUploading(false);
    }
  };

  const handleBackup = async () => {
    setIsBackingUp(true);
    notify("Generating JSON database backup. Keep this file stored securely.");

    try {
      const res = await generateDatabaseBackup();

      if (res.success && res.backupJson) {
        const blob = new Blob([res.backupJson], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = res.filename || "backup.json";
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);

        notify("Backup downloaded successfully.");
        router.refresh();
      } else {
        notify(`Backup failed: ${res.error}`);
      }
    } catch (err: any) {
      notify(`Backup failed: ${err.message || err}`);
    } finally {
      setIsBackingUp(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await updateClinicSettings({
        name,
        registrationNumber: regNo,
        gstin,
        phone,
        email,
        language: lang,
        clinicalAddress,
        operatingHours,
        grievanceOfficerName: grievanceName,
        grievanceOfficerEmail: grievanceEmail,
        grievanceOfficerPhone: grievancePhone,
        sacCode,
      });
      notify("Clinic settings saved successfully.");
      setEditing(false);
      router.refresh();
    } catch (err: any) {
      notify(`Failed to save settings: ${err.message || err}`);
    } finally {
      setSaving(false);
    }
  };

  const handleProfileSave = async () => {
    setProfileSaving(true);
    try {
      await updateAdminProfile({
        id: initialProfile.id,
        firstName,
        lastName,
        mobile,
      });
      notify("Profile updated successfully.");
      setProfileEditing(false);
      router.refresh();
    } catch (err: any) {
      notify(`Failed to update profile: ${err.message || err}`);
    } finally {
      setProfileSaving(false);
    }
  };

  const handleLanguageChange = (newLang: string) => {
    setLang(newLang);
    setLanguage(newLang);
    notify(`Preferred language switched to ${newLang}.`);
  };

  const handleBranchSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setSavingBranch(true);
    try {
      if (editingBranch) {
        await updateBranch(editingBranch.id, {
          name: String(form.get("name") || ""),
          phone: String(form.get("phone") || ""),
          email: String(form.get("email") || ""),
          address: String(form.get("address") || ""),
          city: String(form.get("city") || ""),
          state: String(form.get("state") || ""),
          postalCode: String(form.get("postalCode") || ""),
        });
        notify("Branch updated successfully.");
      } else {
        await createBranch({
          name: String(form.get("name") || ""),
          code: String(form.get("code") || ""),
          phone: String(form.get("phone") || ""),
          email: String(form.get("email") || ""),
          address: String(form.get("address") || ""),
          city: String(form.get("city") || ""),
          state: String(form.get("state") || ""),
          postalCode: String(form.get("postalCode") || ""),
        });
        notify("New branch created successfully.");
      }
      setBranchModalOpen(false);
      setEditingBranch(null);
      router.refresh();
    } catch (err: any) {
      notify(`Branch save failed: ${err.message || err}`);
    } finally {
      setSavingBranch(false);
    }
  };

  return (
    <div className="page-stack settings-layout">
      <div className="settings-nav">
        {NAV_SECTIONS.map((item) => (
          <button
            type="button"
            className={activeSection === item ? "active" : ""}
            key={item}
            onClick={() => setActiveSection(item)}
          >
            {item}
            <ChevronRight size={15} />
          </button>
        ))}
      </div>

      <div className="page-stack">
        {activeSection === "Clinic profile" && (
          <>
            <Panel>
              <div className="settings-heading">
                <div>
                  <span className="panel-kicker">PERSONAL DETAILS</span>
                  <h3>My Profile</h3>
                  <p>Manage your account name and contact info.</p>
                </div>
                {!profileEditing && (
                  <button
                    className="icon-button"
                    onClick={() => setProfileEditing(true)}
                    title="Edit Profile"
                  >
                    <Pencil size={17} />
                  </button>
                )}
              </div>

              <div
                className="clinic-identity"
                style={{
                  borderBottom: "none",
                  paddingBottom: 0,
                  marginBottom: profileEditing ? 0 : 20,
                }}
              >
                <span
                  className="avatar avatar-large"
                  style={{ background: "var(--primary)", color: "white" }}
                >
                  {firstName[0] || ""}
                  {lastName[0] || ""}
                </span>
                <div>
                  <h3>
                    {firstName} {lastName}
                  </h3>
                  <p>{initialProfile.role || "Clinic Administrator"}</p>
                </div>
              </div>

              {profileEditing ? (
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "12px",
                    marginTop: "16px",
                  }}
                >
                  <div className="form-grid">
                    <label>
                      First Name
                      <input
                        value={firstName}
                        onChange={(e) => setFirstName(e.target.value)}
                      />
                    </label>
                    <label>
                      Last Name
                      <input
                        value={lastName}
                        onChange={(e) => setLastName(e.target.value)}
                      />
                    </label>
                  </div>
                  <label>
                    Mobile Number
                    <input
                      value={mobile}
                      onChange={(e) => setMobile(e.target.value)}
                    />
                  </label>
                  <div className="settings-save">
                    <button
                      className="button button-secondary"
                      onClick={() => setProfileEditing(false)}
                    >
                      Cancel
                    </button>
                    <button
                      className="button button-primary"
                      onClick={handleProfileSave}
                      disabled={profileSaving}
                    >
                      {profileSaving ? "Saving..." : "Save profile"}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="settings-data-grid">
                  <span>
                    <small>Mobile Number</small>
                    <strong>{mobile || "—"}</strong>
                  </span>
                  <span>
                    <small>Email</small>
                    <strong>{initialProfile.email || "—"}</strong>
                  </span>
                </div>
              )}
            </Panel>

            <Panel>
              <div className="settings-heading">
                <div>
                  <span className="panel-kicker">ORGANIZATION</span>
                  <h3>Clinic information</h3>
                  <p>
                    Information displayed on prescriptions, invoices, and patient
                    communication.
                  </p>
                </div>
                {!editing ? (
                  <button
                    className="button button-secondary"
                    onClick={() => setEditing(true)}
                  >
                    <Pencil size={16} /> Edit
                  </button>
                ) : (
                  <button
                    className="button button-secondary"
                    onClick={() => setEditing(false)}
                  >
                    <X size={16} /> Cancel
                  </button>
                )}
              </div>
              <div className="clinic-profile-block">
                <span
                  className="clinic-logo"
                  style={{
                    overflow: "hidden",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  {logoUrl ? (
                    <img
                      src={logoUrl}
                      alt="Logo"
                      style={{
                        width: "100%",
                        height: "100%",
                        objectFit: "cover",
                      }}
                    />
                  ) : (
                    <img
                      src="/logo.png"
                      alt="Logo"
                      style={{ width: 40, height: 40, objectFit: "contain" }}
                    />
                  )}
                </span>
                <div>
                  <h3>{name}</h3>
                  <p>
                    {initialSettings.branchName} · {initialSettings.branchCity},{" "}
                    {initialSettings.branchState}
                  </p>
                  <input
                    type="file"
                    ref={fileInputRef}
                    style={{ display: "none" }}
                    accept="image/*"
                    onChange={handleLogoUpload}
                  />
                  <button
                    className="text-button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={logoUploading}
                  >
                    {logoUploading ? "Uploading..." : "Change clinic logo"}
                  </button>
                </div>
              </div>

              {editing ? (
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "12px",
                    marginTop: "16px",
                  }}
                >
                  <div className="form-grid">
                    <label>
                      Clinic Name
                      <input
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                      />
                    </label>
                    <label>
                      Registration number
                      <input
                        value={regNo}
                        onChange={(e) => setRegNo(e.target.value)}
                      />
                    </label>
                  </div>
                  <div className="form-grid">
                    <label>
                      GSTIN
                      <input
                        value={gstin}
                        onChange={(e) => setGstin(e.target.value)}
                      />
                    </label>
                    <label>
                      Clinic phone
                      <input
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                      />
                    </label>
                  </div>
                    <label>
                    Support email
                    <input
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      type="email"
                    />
                  </label>
                  <div className="form-grid">
                    <label>
                      Verified Clinic Address (Rx Letterhead)
                      <input
                        value={clinicalAddress}
                        onChange={(e) => setClinicalAddress(e.target.value)}
                        placeholder="PENDING CLINIC INPUT"
                      />
                    </label>
                    <label>
                      Operating Hours (Rx Letterhead)
                      <input
                        value={operatingHours}
                        onChange={(e) => setOperatingHours(e.target.value)}
                        placeholder="PENDING CLINIC INPUT"
                      />
                    </label>
                  </div>
                  <div className="form-grid">
                    <label>
                      Grievance Officer Name (DPDP)
                      <input
                        value={grievanceName}
                        onChange={(e) => setGrievanceName(e.target.value)}
                        placeholder="PENDING CLINIC INPUT"
                      />
                    </label>
                    <label>
                      Grievance Officer Email
                      <input
                        value={grievanceEmail}
                        onChange={(e) => setGrievanceEmail(e.target.value)}
                        placeholder="PENDING CLINIC INPUT"
                      />
                    </label>
                  </div>
                  <div className="form-grid">
                    <label>
                      Grievance Officer Phone
                      <input
                        value={grievancePhone}
                        onChange={(e) => setGrievancePhone(e.target.value)}
                        placeholder="PENDING CLINIC INPUT"
                      />
                    </label>
                    <label>
                      Healthcare SAC Code (GST Exempt)
                      <input
                        value={sacCode}
                        onChange={(e) => setSacCode(e.target.value)}
                        placeholder="9993"
                      />
                    </label>
                  </div>
                  <div className="settings-save">
                    <button
                      className="button button-secondary"
                      onClick={() => setEditing(false)}
                    >
                      Discard changes
                    </button>
                    <button
                      className="button button-primary"
                      onClick={handleSave}
                      disabled={saving}
                    >
                      {saving ? "Saving..." : "Save settings"}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="settings-data-grid">
                  <span>
                    <small>Registration number</small>
                    <strong>{regNo || "—"}</strong>
                  </span>
                  <span>
                    <small>GSTIN</small>
                    <strong>{gstin || "—"}</strong>
                  </span>
                  <span>
                    <small>Clinic phone</small>
                    <strong>{phone || "—"}</strong>
                  </span>
                  <span>
                    <small>Support email</small>
                    <strong>{email || "PENDING CLINIC INPUT"}</strong>
                  </span>
                  <span>
                    <small>Grievance Officer (DPDP)</small>
                    <strong>
                      {grievanceName
                        ? `${grievanceName}${grievanceEmail ? ` (${grievanceEmail})` : ""}`
                        : "PENDING CLINIC INPUT"}
                    </strong>
                  </span>
                  <span>
                    <small>Clinic Address / Hours</small>
                    <strong>
                      {clinicalAddress || "PENDING CLINIC INPUT"}
                      {operatingHours ? ` · ${operatingHours}` : ""}
                    </strong>
                  </span>
                </div>
              )}
            </Panel>
          </>
        )}

        {activeSection === "Branches" && (
          <Panel>
            <div className="settings-heading">
              <div>
                <span className="panel-kicker">LOCATIONS</span>
                <h3>Clinic Branches ({initialBranches.length})</h3>
                <p>Manage clinic locations, addresses, and contact details.</p>
              </div>
              {isAdmin && (
                <button
                  className="button button-primary"
                  onClick={() => {
                    setEditingBranch(null);
                    setBranchModalOpen(true);
                  }}
                >
                  <Plus size={16} /> Add branch
                </button>
              )}
            </div>

            {initialBranches.length === 0 ? (
              <p style={{ color: "var(--muted)" }}>No branches configured yet.</p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: "12px", marginTop: "12px" }}>
                {initialBranches.map((branch) => (
                  <div
                    key={branch.id}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: "12px",
                      padding: "14px 16px",
                      border: "1px solid var(--line)",
                      borderRadius: "10px",
                      background: "var(--surface-soft)",
                    }}
                  >
                    <div style={{ display: "flex", gap: "12px", alignItems: "flex-start" }}>
                      <span className="card-icon">
                        <Building2 size={18} />
                      </span>
                      <div>
                        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                          <strong>{branch.name}</strong>
                          <span className="badge badge-neutral">{branch.code}</span>
                          <span
                            className={`badge ${branch.isActive ? "badge-success" : "badge-warning"}`}
                          >
                            {branch.isActive ? "Active" : "Inactive"}
                          </span>
                        </div>
                        <small style={{ display: "block", color: "var(--muted)", marginTop: "4px" }}>
                          {[branch.address, branch.city, branch.state, branch.postalCode]
                            .filter(Boolean)
                            .join(", ") || "No address set"}
                        </small>
                        <small style={{ display: "block", color: "var(--muted)" }}>
                          {[branch.phone, branch.email].filter(Boolean).join(" · ")}
                        </small>
                      </div>
                    </div>
                    {isAdmin && (
                      <div style={{ display: "flex", gap: "8px" }}>
                        <button
                          className="button button-secondary button-sm"
                          onClick={() => {
                            setEditingBranch(branch);
                            setBranchModalOpen(true);
                          }}
                        >
                          <Pencil size={14} /> Edit
                        </button>
                        <button
                          className="button button-secondary button-sm"
                          onClick={async () => {
                            try {
                              await updateBranch(branch.id, {
                                name: branch.name,
                                phone: branch.phone,
                                email: branch.email,
                                address: branch.address,
                                city: branch.city,
                                state: branch.state,
                                postalCode: branch.postalCode,
                                isActive: !branch.isActive,
                              });
                              notify(
                                `Branch "${branch.name}" ${!branch.isActive ? "activated" : "deactivated"}.`
                              );
                              router.refresh();
                            } catch (err: any) {
                              notify(`Failed: ${err.message || err}`);
                            }
                          }}
                        >
                          {branch.isActive ? "Disable" : "Enable"}
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Panel>
        )}

        {activeSection === "Notifications" && (
          <Panel>
            <div className="settings-heading">
              <div>
                <span className="panel-kicker">ALERTS &amp; DIGESTS</span>
                <h3>Notification Preferences</h3>
                <p>
                  Control real-time in-app alerts ({integrations?.unreadAlerts ?? 0} unread).
                </p>
              </div>
              <button
                className="button button-secondary"
                onClick={async () => {
                  await markAllAsRead();
                  notify("All clinic alerts marked as read.");
                  router.refresh();
                }}
              >
                <Bell size={16} /> Mark all read
              </button>
            </div>

            {(
              [
                {
                  key: "appointments",
                  title: "Appointment bookings & status updates",
                  desc: "Alert front-desk and doctors when new appointments are scheduled.",
                },
                {
                  key: "followUps",
                  title: "Due & overdue follow-up alerts",
                  desc: "Highlight patients needing continuity-of-care calls today.",
                },
                {
                  key: "labReports",
                  title: "Completed lab reports",
                  desc: "Notify prescribing doctors when diagnostic reports are uploaded.",
                },
                {
                  key: "lowStock",
                  title: "Low medicine inventory & expiry",
                  desc: "Warn when remedies fall below reorder threshold or near expiry.",
                },
              ] as const
            ).map((item) => (
              <div className="setting-row" key={item.key}>
                <div>
                  <strong>{item.title}</strong>
                  <span>{item.desc}</span>
                </div>
                <button
                  type="button"
                  className={`toggle ${notifPrefs[item.key] ? "toggle-on" : ""}`}
                  onClick={async () => {
                    const nextPrefs = {
                      ...notifPrefs,
                      [item.key]: !notifPrefs[item.key],
                    };
                    setNotifPrefs(nextPrefs);
                    if (complianceMigrationPending) {
                      notify("Updated in view (Migration 0001 pending to persist across sessions).");
                      return;
                    }
                    try {
                      const res = await updateUserNotificationPreferences(nextPrefs);
                      if (res.success) {
                        notify(`Saved preference: ${item.title}`);
                      } else {
                        notify(res.error || "Could not save notification preference.");
                      }
                    } catch (err: any) {
                      notify(`Failed saving preference: ${err?.message || err}`);
                    }
                  }}
                >
                  <span />
                </button>
              </div>
            ))}
          </Panel>
        )}

        {activeSection === "WhatsApp & SMS" && (
          <Panel>
            <div className="settings-heading">
              <div>
                <span className="panel-kicker">COMMUNICATION CHANNELS</span>
                <h3>WhatsApp &amp; SMS Gateway</h3>
                <p>Inspect API configuration status and recent outbound notifications.</p>
              </div>
              <Link href="/whatsapp" className="button button-whatsapp">
                <MessageCircleMore size={16} /> Open WhatsApp Center
              </Link>
            </div>

            <div className="settings-data-grid" style={{ marginBottom: "16px" }}>
              <span>
                <small>WhatsApp Cloud API</small>
                <strong>
                  {integrations?.whatsappConfigured
                    ? "Connected (Live)"
                    : "Demo Mode (add WHATSAPP_ACCESS_TOKEN & PHONE_NUMBER_ID)"}
                </strong>
              </span>
              <span>
                <small>SMS Fallback Provider</small>
                <strong>
                  {integrations?.smsConfigured
                    ? "Configured"
                    : "Not configured (optional SMS_PROVIDER_API_KEY)"}
                </strong>
              </span>
            </div>

            <h4 style={{ marginBottom: "8px" }}>Recent Dispatches</h4>
            {integrations && integrations.recentMessages.length > 0 ? (
              <div className="data-table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Recipient</th>
                      <th>Channel</th>
                      <th>Template</th>
                      <th>Status</th>
                      <th>Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {integrations.recentMessages.map((msg) => (
                      <tr key={msg.id}>
                        <td>{msg.recipient}</td>
                        <td>{msg.channel}</td>
                        <td>{msg.template}</td>
                        <td>
                          <span className="badge badge-neutral">{msg.status}</span>
                        </td>
                        <td>
                          {new Date(msg.createdAt).toLocaleString("en-IN", {
                            day: "2-digit",
                            month: "short",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p style={{ color: "var(--muted)", fontSize: "0.875rem" }}>
                No WhatsApp or SMS messages dispatched yet.
              </p>
            )}
          </Panel>
        )}

        {activeSection === "Language & appearance" && (
          <Panel>
            <div className="settings-heading">
              <div>
                <span className="panel-kicker">PERSONALIZATION</span>
                <h3>Language &amp; appearance</h3>
                <p>Choose how Bhagwati Clinic appears for your account.</p>
              </div>
            </div>
            <div className="setting-row">
              <div>
                <strong>Preferred language</strong>
                <span>Dashboard, forms, reports, and patient portal.</span>
              </div>
              <select
                value={storeLanguage}
                onChange={(e) => handleLanguageChange(e.target.value)}
              >
                <option value="EN">English</option>
                <option value="हिंदी">हिंदी</option>
                <option value="मराठी">मराठी</option>
              </select>
            </div>
            <div className="setting-row">
              <div>
                <strong>Dark mode</strong>
                <span>
                  Use a darker clinical workspace in low-light environments.
                </span>
              </div>
              <button
                type="button"
                className={`toggle ${darkMode ? "toggle-on" : ""}`}
                onClick={toggleTheme}
              >
                <span />
              </button>
            </div>
          </Panel>
        )}

        {activeSection === "Security" && (
          <Panel>
            <div className="settings-heading">
              <div>
                <span className="panel-kicker">ACCESS &amp; COMPLIANCE</span>
                <h3>Security &amp; Session Controls</h3>
                <p>Account authentication, role enforcement, and password management.</p>
              </div>
              <span className="connected-pill">
                <i /> Protected
              </span>
            </div>

            <div className="settings-data-grid" style={{ marginBottom: "16px" }}>
              <span>
                <small>Signed-in Role</small>
                <strong>{initialProfile.role || "CLINIC_ADMIN"}</strong>
              </span>
              <span>
                <small>Account Email</small>
                <strong>{initialProfile.email || "—"}</strong>
              </span>
              <span>
                <small>Server Action RBAC</small>
                <strong>Enforced</strong>
              </span>
              <span>
                <small>Storage Encryption</small>
                <strong>Private Bucket + Signed URLs</strong>
              </span>
            </div>

            <div className="backup-card" style={{ marginBottom: "12px" }}>
              <span className="card-icon">
                <ShieldCheck size={20} />
              </span>
              <div style={{ flex: 1 }}>
                <strong>Two-Factor Authentication (Authenticator App / TOTP)</strong>
                <span>
                  {initialMfaStatus?.enabled
                    ? `Enabled (${initialMfaStatus.factors.length} active factor)`
                    : initialMfaStatus?.recommendedForRole
                      ? "Recommended for Doctor / Clinic Admin / Super Admin accounts."
                      : "Optional second-factor TOTP sign-in verification."}
                </span>
                {mfaSetup && (
                  <div style={{ marginTop: "10px", display: "grid", gap: "8px", maxWidth: "360px" }}>
                    <img
                      src={mfaSetup.qrCode}
                      alt="Scan QR code in Authenticator app"
                      style={{ width: 160, height: 160, border: "1px solid var(--line)", borderRadius: 8 }}
                    />
                    <small style={{ fontFamily: "monospace" }}>
                      Manual Secret: {mfaSetup.secret}
                    </small>
                    <div style={{ display: "flex", gap: "8px" }}>
                      <input
                        placeholder="6-digit code"
                        value={mfaVerifyCode}
                        onChange={(e) => setMfaVerifyCode(e.target.value)}
                        maxLength={6}
                      />
                      <button
                        type="button"
                        className="button button-primary button-sm"
                        disabled={mfaBusy}
                        onClick={async () => {
                          setMfaBusy(true);
                          try {
                            const res = await verifyMfaEnrollment(mfaSetup.factorId, mfaVerifyCode);
                            if (res.success) {
                              setMfaSetup(null);
                              setMfaVerifyCode("");
                              notify("MFA enabled successfully.");
                              router.refresh();
                            } else {
                              notify(res.error || "Invalid verification code.");
                            }
                          } finally {
                            setMfaBusy(false);
                          }
                        }}
                      >
                        Verify
                      </button>
                    </div>
                  </div>
                )}
              </div>
              {initialMfaStatus?.enabled && initialMfaStatus.factors[0] ? (
                <button
                  type="button"
                  className="button button-secondary"
                  disabled={mfaBusy}
                  onClick={async () => {
                    setMfaBusy(true);
                    try {
                      const res = await unenrollMfaFactor(initialMfaStatus.factors[0].id);
                      if (res.success) {
                        notify("MFA factor removed.");
                        router.refresh();
                      } else {
                        notify(res.error || "Failed to disable MFA.");
                      }
                    } finally {
                      setMfaBusy(false);
                    }
                  }}
                >
                  Disable MFA
                </button>
              ) : (
                <button
                  type="button"
                  className="button button-secondary"
                  disabled={mfaBusy || !initialMfaStatus?.configured}
                  onClick={async () => {
                    setMfaBusy(true);
                    try {
                      const res = await enrollMfaTotp();
                      if (res.success && res.factorId && res.qrCode && res.secret) {
                        setMfaSetup({
                          factorId: res.factorId,
                          qrCode: res.qrCode,
                          secret: res.secret,
                        });
                      } else {
                        notify(res.error || "Could not start MFA setup.");
                      }
                    } finally {
                      setMfaBusy(false);
                    }
                  }}
                >
                  Setup TOTP MFA
                </button>
              )}
            </div>

            <div className="backup-card">
              <span className="card-icon">
                <KeyRound size={20} />
              </span>
              <div>
                <strong>Reset account password</strong>
                <span>
                  Send a secure password reset link to {initialProfile.email || "your email"}.
                </span>
              </div>
              <button
                className="button button-secondary"
                disabled={sendingReset || !initialProfile.email}
                onClick={async () => {
                  if (!initialProfile.email) return;
                  setSendingReset(true);
                  try {
                    const res = await requestPasswordReset(initialProfile.email);
                    notify(res.message);
                  } catch (err: any) {
                    notify(`Error: ${err.message || err}`);
                  } finally {
                    setSendingReset(false);
                  }
                }}
              >
                {sendingReset ? "Sending..." : "Send reset email"}
              </button>
            </div>
          </Panel>
        )}

        {activeSection === "Backup & restore" && (
          <Panel>
            <div className="settings-heading">
              <div>
                <span className="panel-kicker">DATA PROTECTION</span>
                <h3>Cloud backup</h3>
                <p>Export full JSON database backups (patients, prescriptions, labs, billing).</p>
              </div>
              <span className="connected-pill">
                <i /> Healthy
              </span>
            </div>
            <div className="backup-card" style={{ marginBottom: "12px" }}>
              <span className="card-icon">
                <ShieldCheck size={20} />
              </span>
              <div style={{ flex: 1 }}>
                <strong>Two-Factor Authentication (Authenticator App / TOTP)</strong>
                <span>
                  {initialMfaStatus?.enabled
                    ? `Enabled (${initialMfaStatus.factors.length} active factor)`
                    : initialMfaStatus?.recommendedForRole
                      ? "Recommended for Doctor / Clinic Admin / Super Admin accounts."
                      : "Optional second-factor TOTP sign-in verification."}
                </span>
                {mfaSetup && (
                  <div style={{ marginTop: "10px", display: "grid", gap: "8px", maxWidth: "360px" }}>
                    <img
                      src={mfaSetup.qrCode}
                      alt="Scan QR code in Authenticator app"
                      style={{ width: 160, height: 160, border: "1px solid var(--line)", borderRadius: 8 }}
                    />
                    <small style={{ fontFamily: "monospace" }}>
                      Manual Secret: {mfaSetup.secret}
                    </small>
                    <div style={{ display: "flex", gap: "8px" }}>
                      <input
                        placeholder="6-digit code"
                        value={mfaVerifyCode}
                        onChange={(e) => setMfaVerifyCode(e.target.value)}
                        maxLength={6}
                      />
                      <button
                        type="button"
                        className="button button-primary button-sm"
                        disabled={mfaBusy}
                        onClick={async () => {
                          setMfaBusy(true);
                          try {
                            const res = await verifyMfaEnrollment(mfaSetup.factorId, mfaVerifyCode);
                            if (res.success) {
                              setMfaSetup(null);
                              setMfaVerifyCode("");
                              notify("MFA enabled successfully.");
                              router.refresh();
                            } else {
                              notify(res.error || "Invalid verification code.");
                            }
                          } finally {
                            setMfaBusy(false);
                          }
                        }}
                      >
                        Verify
                      </button>
                    </div>
                  </div>
                )}
              </div>
              {initialMfaStatus?.enabled && initialMfaStatus.factors[0] ? (
                <button
                  type="button"
                  className="button button-secondary"
                  disabled={mfaBusy}
                  onClick={async () => {
                    setMfaBusy(true);
                    try {
                      const res = await unenrollMfaFactor(initialMfaStatus.factors[0].id);
                      if (res.success) {
                        notify("MFA factor removed.");
                        router.refresh();
                      } else {
                        notify(res.error || "Failed to disable MFA.");
                      }
                    } finally {
                      setMfaBusy(false);
                    }
                  }}
                >
                  Disable MFA
                </button>
              ) : (
                <button
                  type="button"
                  className="button button-secondary"
                  disabled={mfaBusy || !initialMfaStatus?.configured}
                  onClick={async () => {
                    setMfaBusy(true);
                    try {
                      const res = await enrollMfaTotp();
                      if (res.success && res.factorId && res.qrCode && res.secret) {
                        setMfaSetup({
                          factorId: res.factorId,
                          qrCode: res.qrCode,
                          secret: res.secret,
                        });
                      } else {
                        notify(res.error || "Could not start MFA setup.");
                      }
                    } finally {
                      setMfaBusy(false);
                    }
                  }}
                >
                  Setup TOTP MFA
                </button>
              )}
            </div>

            <div className="backup-card">
              <span className="card-icon">
                <ShieldCheck size={21} />
              </span>
              <div>
                <strong>Manual &amp; scheduled backups</strong>
                <span>
                  {initialBackups[0]
                    ? `Last backup: ${new Date(initialBackups[0].startedAt).toLocaleString("en-IN")} (${initialBackups[0].sizeKb} KB)`
                    : "No manual backups recorded yet."}
                </span>
              </div>
              <button
                className="button button-secondary"
                onClick={handleBackup}
                disabled={isBackingUp || !isAdmin}
              >
                {isBackingUp ? "Backing up..." : "Back up now"}
              </button>
            </div>

            {initialBackups.length > 0 && (
              <div className="data-table-wrap" style={{ marginTop: "16px" }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>File</th>
                      <th>Type</th>
                      <th>Size</th>
                      <th>Status</th>
                      <th>Created</th>
                    </tr>
                  </thead>
                  <tbody>
                    {initialBackups.map((b) => (
                      <tr key={b.id}>
                        <td><code>{b.storagePath}</code></td>
                        <td>{b.type}</td>
                        <td>{b.sizeKb} KB</td>
                        <td>
                          <span className="badge badge-success">
                            <CheckCircle2 size={12} /> {b.status}
                          </span>
                        </td>
                        <td>{new Date(b.startedAt).toLocaleString("en-IN")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        )}

        {activeSection === "Audit logs" && (
          <Panel>
            <div className="settings-heading">
              <div>
                <span className="panel-kicker">COMPLIANCE</span>
                <h3>Recent Audit Activity</h3>
                <p>Track clinical, billing, and configuration changes across the clinic.</p>
              </div>
              {isAdmin && (
                <Link href="/audit" className="button button-primary">
                  <ShieldAlert size={16} /> Open full Audit Log
                </Link>
              )}
            </div>

            {!isAdmin ? (
              <p style={{ color: "var(--muted)" }}>
                Audit logs are restricted to Clinic Admins and Super Admins.
              </p>
            ) : recentAuditLogs.length === 0 ? (
              <p style={{ color: "var(--muted)" }}>No audit activity recorded yet.</p>
            ) : (
              <div className="data-table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Timestamp</th>
                      <th>Action</th>
                      <th>Entity</th>
                      <th>User</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recentAuditLogs.map((log) => (
                      <tr key={log.id}>
                        <td>
                          {new Date(log.timestamp).toLocaleString("en-IN", {
                            day: "2-digit",
                            month: "short",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </td>
                        <td>
                          <span className="badge badge-amber">{log.action}</span>
                        </td>
                        <td>{log.entity}</td>
                        <td>{log.user}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        )}
      </div>

      {branchModalOpen && (
        <Modal
          title={editingBranch ? `Edit Branch · ${editingBranch.name}` : "Add New Branch"}
          onClose={() => {
            setBranchModalOpen(false);
            setEditingBranch(null);
          }}
        >
          <form className="form-stack" onSubmit={handleBranchSubmit}>
            <div className="form-grid">
              <label>
                Branch Name *
                <input
                  name="name"
                  defaultValue={editingBranch?.name || ""}
                  placeholder="e.g. Aundh Clinic"
                  required
                />
              </label>
              {!editingBranch && (
                <label>
                  Branch Code *
                  <input
                    name="code"
                    placeholder="e.g. AUNDH"
                    required
                  />
                </label>
              )}
            </div>
            <div className="form-grid">
              <label>
                Phone
                <input
                  name="phone"
                  defaultValue={editingBranch?.phone || ""}
                  placeholder="+91 ..."
                />
              </label>
              <label>
                Email
                <input
                  name="email"
                  type="email"
                  defaultValue={editingBranch?.email || ""}
                  placeholder="branch@bhagavaticlinic.in"
                />
              </label>
            </div>
            <label>
              Address
              <textarea
                name="address"
                defaultValue={editingBranch?.address || ""}
                placeholder="Street, locality"
              />
            </label>
            <div className="form-grid">
              <label>
                City
                <input name="city" defaultValue={editingBranch?.city || ""} />
              </label>
              <label>
                State
                <input name="state" defaultValue={editingBranch?.state || "Maharashtra"} />
              </label>
            </div>
            <label>
              Postal Code
              <input name="postalCode" defaultValue={editingBranch?.postalCode || ""} />
            </label>
            <div className="modal-actions">
              <button
                type="button"
                className="button button-secondary"
                onClick={() => {
                  setBranchModalOpen(false);
                  setEditingBranch(null);
                }}
                disabled={savingBranch}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="button button-primary"
                disabled={savingBranch}
              >
                {savingBranch ? "Saving..." : editingBranch ? "Save Branch" : "Create Branch"}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
