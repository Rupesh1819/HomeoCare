import type { UserRole } from "@prisma/client";

export type AssuranceLevel = "aal1" | "aal2" | (string & {}) | null | undefined;

/**
 * Returns true if the session must complete a 2nd-factor (TOTP) step-up
 * before accessing any clinic route, patient record, or Server Action.
 */
export function isMfaStepUpRequired(
  currentLevel: AssuranceLevel,
  nextLevel: AssuranceLevel
): boolean {
  return nextLevel === "aal2" && currentLevel !== "aal2";
}

/**
 * Requires verified AAL2 MFA for privileged clinical/admin roles by default in
 * production (unless explicitly disabled via REQUIRE_PRIVILEGED_MFA=false), and
 * when REQUIRE_PRIVILEGED_MFA=true in non-production environments.
 */
export function requiresPrivilegedMfaEnrollment(role: UserRole): boolean {
  const isPrivileged =
    role === "SUPER_ADMIN" || role === "CLINIC_ADMIN" || role === "DOCTOR";
  if (!isPrivileged) return false;
  if (process.env.NODE_ENV === "production") {
    return process.env.REQUIRE_PRIVILEGED_MFA !== "false";
  }
  return process.env.REQUIRE_PRIVILEGED_MFA === "true";
}
