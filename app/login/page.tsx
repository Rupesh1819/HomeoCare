"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  ChevronRight,
  HeartPulse,
  HelpCircle,
  LockKeyhole,
  Mail,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import {
  getPendingMfaChallenge,
  login,
  requestPasswordReset,
  verifyLoginMfa,
} from "@/app/actions/auth";

export default function LoginPage() {
  const router = useRouter();
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [infoMsg, setInfoMsg] = useState("");
  const [emailInput, setEmailInput] = useState("");
  const [isPending, setIsPending] = useState(false);
  const [mfaChallengeFactorId, setMfaChallengeFactorId] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState("");

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams(window.location.search);
    if (params.get("mfa") !== "required") return;

    getPendingMfaChallenge()
      .then((res) => {
        if (!active || !res.required || !res.factorId) return;
        setMfaChallengeFactorId(res.factorId);
        setInfoMsg("Multi-factor authentication verification is required to continue.");
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMsg("");
    setInfoMsg("");
    setIsPending(true);

    if (mfaChallengeFactorId) {
      try {
        const res = await verifyLoginMfa(mfaChallengeFactorId, mfaCode);
        if (res.error) {
          setErrorMsg(res.error);
          setIsPending(false);
        } else {
          router.refresh();
          router.push("/");
        }
      } catch (err: any) {
        setErrorMsg(err?.message || "MFA verification failed.");
        setIsPending(false);
      }
      return;
    }

    const formData = new FormData(e.currentTarget);

    try {
      const result = await login(formData);
      if (result?.error) {
        setErrorMsg(result.error);
        setIsPending(false);
      } else if (result?.mfaRequired && result.factorId) {
        setMfaChallengeFactorId(result.factorId);
        setInfoMsg("Multi-factor authentication required. Enter your 6-digit authenticator code.");
        setIsPending(false);
      } else {
        router.refresh(); // Force Next.js to re-fetch Server Components with new cookies
        router.push("/");
      }
    } catch (err: any) {
      setErrorMsg(err?.message || "An unexpected error occurred.");
      setIsPending(false);
    }
  };

  const handleForgotPassword = async () => {
    setErrorMsg("");
    setInfoMsg("");
    if (!emailInput.trim()) {
      setErrorMsg("Enter your email address first to receive a password reset link.");
      return;
    }
    setIsPending(true);
    try {
      const res = await requestPasswordReset(emailInput);
      if (res.success) setInfoMsg(res.message);
      else setErrorMsg(res.message);
    } catch (err: any) {
      setErrorMsg(err?.message || "Could not send password reset email.");
    } finally {
      setIsPending(false);
    }
  };

  return (
    <div className="login-page">
      <section className="login-brand-panel">
        <div className="brand-lockup brand-lockup-light">
          <span className="brand-mark" style={{ background: 'transparent', padding: 0 }}>
            <img src="/logo.png" alt="Logo" style={{ width: 32, height: 32, objectFit: 'contain' }} />
          </span>
          <div>
            <strong>Clinic Management</strong>
            <small>Enterprise Portal</small>
          </div>
        </div>
        <div className="login-hero">
          <span className="eyebrow-light">CLINICAL PRECISION, SIMPLIFIED</span>
          <h1>Better care begins with a complete patient story.</h1>
          <p>
            One secure workspace for consultations, appointments, prescriptions,
            reports, billing, and meaningful follow-up.
          </p>
          <div className="trust-row">
            <span>
              <ShieldCheck size={18} /> Role-based security
            </span>
            <span>
              <Activity size={18} /> Live practice insights
            </span>
          </div>
        </div>
        <div className="login-quote">
          <div className="doctor-avatar">CM</div>
          <div>
            <p>&ldquo;Every detail is exactly where the care team needs it.&rdquo;</p>
            <span>Clinical Care Operations</span>
          </div>
        </div>
      </section>

      <section className="login-form-panel">
        <div className="mobile-login-brand">
          <span className="brand-mark" style={{ background: 'transparent', padding: 0, boxShadow: 'none' }}>
            <img src="/logo.png" alt="Logo" style={{ width: 28, height: 28, objectFit: 'contain' }} />
          </span>
          <strong>Clinic Management</strong>
        </div>
        <form className="login-card" onSubmit={handleSubmit}>
          <span className="kicker">SECURE CLINIC ACCESS</span>
          <h2>Welcome back, Doctor</h2>
          <p>
            Sign in to access your clinical dashboard and patient records.
          </p>

          {errorMsg && (
            <div className="security-note" style={{ color: "#ef4444", backgroundColor: "#fef2f2", borderColor: "#fca5a5" }}>
              <ShieldCheck size={16} /> {errorMsg}
            </div>
          )}

          {infoMsg && (
            <div className="security-note" style={{ color: "#047857", backgroundColor: "#ecfdf5", borderColor: "#a7f3d0" }}>
              <ShieldCheck size={16} /> {infoMsg}
            </div>
          )}

          {mfaChallengeFactorId ? (
            <>
              <label className="field-label" htmlFor="mfaCode">
                Authenticator 6-Digit Code
              </label>
              <div className="input-with-icon">
                <LockKeyhole size={17} />
                <input
                  id="mfaCode"
                  name="mfaCode"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  placeholder="Enter 6-digit TOTP code"
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value)}
                  required
                  autoFocus
                />
              </div>
              <div className="login-options">
                <button
                  type="button"
                  onClick={() => {
                    setMfaChallengeFactorId(null);
                    setMfaCode("");
                    setErrorMsg("");
                    setInfoMsg("");
                  }}
                >
                  Back to password login
                </button>
              </div>
              <button className="button button-primary button-full" type="submit" disabled={isPending}>
                {isPending ? "Verifying MFA..." : "Verify & Sign In"}
                {!isPending && <ChevronRight size={17} />}
              </button>
            </>
          ) : (
            <>
          <label className="field-label" htmlFor="email">
            Email address
          </label>
          <div className="input-with-icon">
            <Mail size={17} />
            <input
              id="email"
              name="email"
              type="email"
              placeholder="Enter email"
              value={emailInput}
              onChange={(e) => setEmailInput(e.target.value)}
              required
            />
          </div>

          <label className="field-label" htmlFor="password">
            Password
          </label>
          <div className="input-with-icon">
            <LockKeyhole size={17} />
            <input
              id="password"
              name="password"
              type={showPassword ? "text" : "password"}
              placeholder="Enter your password"
              required
            />
            <button
              className="icon-button inline-icon"
              type="button"
              aria-label="Toggle password visibility"
              onClick={() => setShowPassword((v) => !v)}
            >
              {showPassword ? <X size={16} /> : <Sparkles size={16} />}
            </button>
          </div>

          <div className="login-options">
            <label>
              <input type="checkbox" defaultChecked /> Remember me
            </label>
            <button type="button" onClick={handleForgotPassword} disabled={isPending}>
              Forgot password?
            </button>
          </div>

          <button className="button button-primary button-full" type="submit" disabled={isPending}>
            {isPending ? "Securing session..." : "Login to Bhagwati Clinic"}
            {!isPending && <ChevronRight size={17} />}
          </button>
            </>
          )}

          <div className="login-support">
            <HelpCircle size={16} />
            Technical difficulty?{" "}
            <a href="mailto:support@bhagavaticlinic.in">Contact IT support</a>
          </div>
          <div className="security-note">
            <ShieldCheck size={16} /> Encrypted healthcare workspace ·{" "}
            <Link href="/privacy-policy" style={{ textDecoration: "underline", color: "inherit" }}>
              Patient Privacy &amp; DPDP Notice
            </Link>
          </div>
        </form>
      </section>
    </div>
  );
}
