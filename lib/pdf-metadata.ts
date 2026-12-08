export const MISSING_CLINIC_CONFIG = "PENDING CLINIC INPUT";

export type ClinicDocumentMetaInput = {
  clinicName?: string | null;
  branchName?: string | null;
  clinicPhone?: string | null;
  clinicAddress?: string | null;
  timings?: string | null;
  gstin?: string | null;
  doctorName?: string | null;
  doctorReg?: string | null;
  doctorDegrees?: string[] | null;
};

/**
 * Resolves clinic and doctor metadata strictly from supplied verified DB values.
 * Never substitutes another clinic's or clinician's hardcoded identity.
 */
export function sanitizeClinicDocumentMeta(input: ClinicDocumentMetaInput) {
  const safeDegrees = (input.doctorDegrees || [])
    .map((d) => d.trim())
    .filter((d) => d.length > 0 && /^[\x00-\x7F]+$/.test(d));

  return {
    clinicName: input.clinicName?.trim() || "Clinic Identity Not Configured",
    branchName: input.branchName?.trim() || `Branch: ${MISSING_CLINIC_CONFIG}`,
    clinicPhone: input.clinicPhone?.trim() || `Phone: ${MISSING_CLINIC_CONFIG}`,
    clinicAddress: input.clinicAddress?.trim() || `Address: ${MISSING_CLINIC_CONFIG}`,
    timings: input.timings?.trim() || "Consultation Hours: Configure in Clinic Settings",
    gstin: input.gstin?.trim() || "",
    doctorName: input.doctorName?.trim() || "Attending Clinician",
    doctorReg: input.doctorReg?.trim() || MISSING_CLINIC_CONFIG,
    doctorDegrees: safeDegrees,
  };
}
