"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LockKeyhole, LogOut, ShieldCheck } from "lucide-react";
import { enrollMfaTotp, logout, verifyMfaEnrollment } from "@/app/actions/auth";

export function MfaEnrollClient({
  userName,
  userRole,
}: {
  userName: string;
  userRole: string;
}) {
  const router = useRouter();
  const [factorId, setFactorId] = useState<string | null>(null);
  const [qrCode, setQrCode] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const handleStart = async () => {
    setErrorMsg("");
    setBusy(true);
    try {
      const res = await enrollMfaTotp(`${userRole} Authenticator`);
      if (!res.success || !res.factorId) {
        setErrorMsg(res.error || "Could not start MFA enrollment.");
      } else {
        setFactorId(res.factorId);
        setQrCode(res.qrCode || null);
        setSecret(res.secret || null);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed initializing MFA enrollment.");
    } finally {
      setBusy(false);
    }
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!factorId) return;
    setErrorMsg("");
    setBusy(true);
    try {
      const res = await verifyMfaEnrollment(factorId, code);
      if (!res.success) {
        setErrorMsg(res.error || "Invalid authenticator code.");
        setBusy(false);
        return;
      }
      router.refresh();
      router.push("/");
    } catch (err: any) {
      setErrorMsg(err?.message || "Verification failed.");
      setBusy(false);
    }
  };

  return (
    <div className="login-page" style={{ gridTemplateColumns: "1fr" }}>
      <section className="login-form-panel">
        <div className="login-card" style={{ maxWidth: 460 }}>
          <span className="kicker">MANDATORY SECURITY SETUP</span>
          <h2>Enable Two-Factor Authentication</h2>
          <p>
            Signed in as <strong>{userName}</strong> ({userRole}). Privileged clinical
            and administrative roles must verify an authenticator app before accessing
            patient records.
          </p>

          {errorMsg && (
            <div
              className="security-note"
              style={{
                color: "#ef4444",
                backgroundColor: "#fef2f2",
                borderColor: "#fca5a5",
              }}
            >
              <ShieldCheck size={16} /> {errorMsg}
            </div>
          )}

          {!factorId ? (
            <div style={{ display: "grid", gap: "12px", marginTop: "16px" }}>
              <button
                type="button"
                className="button button-primary"
                onClick={handleStart}
                disabled={busy}
              >
                <ShieldCheck size={16} />
                {busy ? "Generating QR code..." : "Set Up Authenticator App"}
              </button>
              <button
                type="button"
                className="button button-secondary"
                onClick={async () => {
                  await logout();
                  router.push("/login");
                }}
              >
                <LogOut size={16} /> Sign out
              </button>
            </div>
          ) : (
            <form onSubmit={handleVerify} style={{ display: "grid", gap: "12px", marginTop: "16px" }}>
              {qrCode && (
                <div style={{ textAlign: "center", background: "#fff", padding: 12, borderRadius: 8 }}>
                  <img
                    src={qrCode}
                    alt="TOTP MFA QR Code"
                    style={{ width: 180, height: 180, margin: "0 auto" }}
                  />
                </div>
              )}
              {secret && (
                <div style={{ fontSize: "0.8rem", wordBreak: "break-all", color: "var(--muted)" }}>
                  Manual key: <code>{secret}</code>
                </div>
              )}
              <label className="field-label" htmlFor="enrollMfaCode">
                Enter 6-digit verification code
              </label>
              <div className="input-with-icon">
                <LockKeyhole size={17} />
                <input
                  id="enrollMfaCode"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  placeholder="123456"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  required
                />
              </div>
              <button type="submit" className="button button-primary" disabled={busy}>
                {busy ? "Verifying..." : "Verify & Continue"}
              </button>
            </form>
          )}
        </div>
      </section>
    </div>
  );
}
