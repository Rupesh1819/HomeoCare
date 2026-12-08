import Link from "next/link";
import { ArrowLeft, FileText, LockKeyhole, ShieldCheck } from "lucide-react";
import { getPublicPrivacyPolicyData } from "@/lib/public-privacy";

export const dynamic = "force-dynamic";

export default async function PublicPrivacyPolicyPage() {
  const data = await getPublicPrivacyPolicyData();

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-10 text-slate-900">
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/login"
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
          >
            <ArrowLeft size={16} />
            Back to Clinic Sign In
          </Link>
          <span
            className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-semibold ${
              data.isDraft
                ? "border border-amber-300 bg-amber-50 text-amber-800"
                : "border border-emerald-300 bg-emerald-50 text-emerald-800"
            }`}
          >
            <ShieldCheck size={14} />
            {data.isDraft
              ? "DRAFT — PENDING CLINIC OWNER & LEGAL APPROVAL"
              : `ACTIVE NOTICE (${data.publishedNotice?.version})`}
          </span>
        </div>

        <article className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-10">
          <header className="border-b border-slate-200 pb-6">
            <div className="mb-2 inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-teal-700">
              <FileText size={14} />
              Digital Personal Data Protection (DPDP Act, 2023) &amp; IT (SPDI) Rules Notice
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              {data.publishedNotice?.title || "Patient Privacy Policy & Data Protection Notice"}
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              {data.publishedNotice?.summary ||
                "Explains how outpatient personal and medical data is collected, used, secured, retained, and protected at our clinic."}
            </p>
            <div className="mt-4 flex flex-wrap gap-4 text-xs text-slate-500">
              <span>
                <strong>Version:</strong> {data.publishedNotice?.version || "v1.0-DRAFT"}
              </span>
              {data.publishedNotice?.publishedAt && (
                <span>
                  <strong>Published:</strong>{" "}
                  {new Date(data.publishedNotice.publishedAt).toLocaleDateString("en-IN", {
                    year: "numeric",
                    month: "short",
                    day: "numeric",
                  })}
                </span>
              )}
              <span>
                <strong>Entity:</strong> {data.clinicName}
              </span>
            </div>
          </header>

          {data.publishedNotice ? (
            <section className="mt-6 space-y-6">
              <div className="whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50 p-5 text-sm leading-relaxed text-slate-800">
                {data.publishedNotice.content}
              </div>
            </section>
          ) : (
            <div className="mt-6 space-y-6 text-sm leading-relaxed text-slate-700">
              <section className="space-y-2">
                <h2 className="text-base font-semibold text-slate-900">1. Who We Are</h2>
                <p>
                  This Privacy Notice applies to personal and health information collected by{" "}
                  <strong>{data.clinicName}</strong>, located at{" "}
                  <strong>{data.clinicAddress}</strong>, Maharashtra, India.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-semibold text-slate-900">
                  2. Categories of Personal &amp; Health Data Collected
                </h2>
                <ul className="list-disc space-y-1 pl-5">
                  <li>
                    <strong>Identity &amp; Contact Details:</strong> Full name, age or date of
                    birth, gender, mobile number, address, and emergency/guardian contact details.
                  </li>
                  <li>
                    <strong>Clinical &amp; Diagnostic Records:</strong> Presenting complaints,
                    symptoms, vitals, clinical observations, treatment plans, prescriptions,
                    laboratory orders, and uploaded medical or diagnostic reports.
                  </li>
                  <li>
                    <strong>Administrative &amp; Billing Records:</strong> Appointments, follow-up
                    reminders, itemized invoices, and payment mode/reference (never storing card
                    CVV, card PIN, or UPI PIN).
                  </li>
                </ul>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-semibold text-slate-900">
                  3. Purpose, Lawful Basis &amp; Optional Consents
                </h2>
                <ul className="list-disc space-y-1 pl-5">
                  <li>
                    Used strictly to deliver outpatient medical consultation, prescriptions,
                    in-clinic medicine dispensing, diagnostic coordination, billing receipts, and
                    applicable clinical/tax recordkeeping.
                  </li>
                  <li>
                    Optional WhatsApp or SMS follow-up reminders are sent only when separately
                    opted in under recorded consent and may be withdrawn at any time without
                    affecting clinical care.
                  </li>
                  <li>
                    Video teleconsultation, AI clinical assistance, and online payment gateway
                    processing remain disabled until dedicated regulatory safeguards are verified.
                  </li>
                </ul>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-semibold text-slate-900">
                  4. Security Safeguards &amp; Third-Party Infrastructure
                </h2>
                <p>
                  We do <strong>not</strong> sell patient data or share health records for
                  advertising or external AI training. Clinical data is protected with PostgreSQL
                  Row Level Security (RLS), private encrypted medical report storage with scoped
                  time-limited URLs, append-only audit and billing logs, strict role-based access
                  control, and multi-factor authentication (TOTP) for privileged clinical/admin
                  staff.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-semibold text-slate-900">
                  5. Data Retention &amp; Deletion
                </h2>
                <p>
                  Records are retained only for ongoing patient care and statutory clinical/tax
                  durations approved under the clinic&apos;s Retention Schedule. Clinical, financial,
                  and audit records subject to statutory retention obligations are safeguarded and
                  never silently destroyed.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-semibold text-slate-900">
                  6. Your DPDP &amp; SPDI Rights
                </h2>
                <p>
                  Under the Digital Personal Data Protection Act, 2023 (as operationalized ahead of
                  May 13, 2027) and the Information Technology (Reasonable Security Practices and
                  Procedures and Sensitive Personal Data or Information) Rules, 2011, you may request
                  access/summary of your data, correction of inaccurate details, withdrawal of
                  optional consent, erasure of non-mandated records, or submit a grievance.
                </p>
              </section>
            </div>
          )}

          <section className="mt-8 rounded-xl border border-slate-200 bg-slate-50 p-5">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-900">
              Designated Grievance Officer (DPDP / SPDI)
            </h2>
            <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-3">
              <div>
                <dt className="text-xs text-slate-500">Name</dt>
                <dd className="font-medium text-slate-900">{data.grievanceOfficerName}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Email</dt>
                <dd className="font-medium text-slate-900">{data.grievanceOfficerEmail}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Phone</dt>
                <dd className="font-medium text-slate-900">{data.grievanceOfficerPhone}</dd>
              </div>
            </dl>
          </section>

          <footer className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <LockKeyhole size={13} /> Protected Healthcare Platform — Bhagwati Clinic
            </span>
            <Link href="/privacy" className="font-medium text-teal-700 hover:underline">
              Staff Privacy Governance Portal (Sign-in Required)
            </Link>
          </footer>
        </article>
      </div>
    </main>
  );
}
