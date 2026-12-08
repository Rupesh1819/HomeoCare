import { prisma } from "@/lib/prisma";
import { createClient } from "@/lib/supabase/server";
import type { UserRole } from "@prisma/client";
import { redirect } from "next/navigation";
import { cache } from "react";
import {
  isMfaStepUpRequired,
  requiresPrivilegedMfaEnrollment,
} from "@/lib/mfa-policy";

export type AuthenticatedUser = {
  id: string;
  authUserId: string | null;
  clinicId: string;
  firstName: string;
  lastName: string;
  email: string;
  mobile: string;
  role: UserRole;
  isDemo: boolean;
};

export function isSupabaseConfigured(): boolean {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  return Boolean(
    supabaseUrl &&
      supabaseAnonKey &&
      !supabaseUrl.includes("your-project") &&
      !supabaseAnonKey.includes("your-anon-key")
  );
}

/**
 * Resolves the currently signed-in database user.
 * Memoized per server request with React cache() to eliminate duplicate auth/DB round-trips.
 * Never falls back to an owner/admin account when Supabase is configured.
 */
export const getCurrentUser = cache(async (): Promise<AuthenticatedUser | null> => {
  if (!isSupabaseConfigured()) {
    if (process.env.NODE_ENV === "production") {
      return null;
    }
    const owner =
      (await prisma.user.findFirst({
        where: { email: "doctor@bhagavaticlinic.in", isActive: true },
      })) ||
      (await prisma.user.findFirst({
        where: { isActive: true, role: { in: ["SUPER_ADMIN", "CLINIC_ADMIN", "DOCTOR"] } },
      }));

    if (!owner) return null;

    return {
      id: owner.id,
      authUserId: owner.authUserId,
      clinicId: owner.clinicId,
      firstName: owner.firstName,
      lastName: owner.lastName,
      email: owner.email,
      mobile: owner.mobile || "",
      role: owner.email === "doctor@bhagavaticlinic.in" ? "SUPER_ADMIN" : owner.role,
      isDemo: true,
    };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return null;
  }

  // Strictly block partial AAL1 sessions when MFA step-up (AAL2) is required
  // and fail closed if the assurance check itself errors.
  try {
    const { data: aalData, error: aalError } =
      await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (
      aalError ||
      !aalData ||
      isMfaStepUpRequired(aalData.currentLevel, aalData.nextLevel)
    ) {
      return null;
    }
  } catch (err) {
    console.error("[auth] Failed validating MFA assurance level:", err);
    return null;
  }

  let dbUser = await prisma.user.findUnique({
    where: { authUserId: user.id },
  });

  if (!dbUser && user.email) {
    dbUser = await prisma.user.findFirst({
      where: { email: { equals: user.email, mode: "insensitive" } },
    });

    if (dbUser && !dbUser.authUserId) {
      dbUser = await prisma.user.update({
        where: { id: dbUser.id },
        data: { authUserId: user.id },
      });
    }
  }

  if (!dbUser || !dbUser.isActive || dbUser.role === "PATIENT") {
    return null;
  }

  const isOwner = dbUser.email === "doctor@bhagavaticlinic.in";
  const resolvedRole: UserRole = isOwner ? "SUPER_ADMIN" : dbUser.role;

  if (requiresPrivilegedMfaEnrollment(resolvedRole)) {
    const { data: aalData, error: aalError } =
      await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aalError || aalData?.currentLevel !== "aal2") {
      return null;
    }
  }

  return {
    id: dbUser.id,
    authUserId: dbUser.authUserId,
    clinicId: dbUser.clinicId,
    firstName: dbUser.firstName,
    lastName: dbUser.lastName,
    email: dbUser.email,
    mobile: dbUser.mobile || "",
    role: resolvedRole,
    isDemo: false,
  };
});

/**
 * Resolves a privileged staff session that is authenticated at AAL1 with NO verified
 * MFA factor yet (`nextLevel === "aal1"`), strictly for `/mfa-enroll` setup.
 * Never returns a user if `nextLevel === "aal2"` (enrolled MFA must complete `/login?mfa=required`).
 */
export const getMfaEnrollmentUser = cache(async (): Promise<AuthenticatedUser | null> => {
  if (!isSupabaseConfigured()) return null;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  try {
    const { data: aalData, error: aalError } =
      await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (
      aalError ||
      !aalData ||
      isMfaStepUpRequired(aalData.currentLevel, aalData.nextLevel) ||
      aalData.nextLevel === "aal2"
    ) {
      return null;
    }
  } catch {
    return null;
  }

  let dbUser = await prisma.user.findUnique({
    where: { authUserId: user.id },
  });
  if (!dbUser && user.email) {
    dbUser = await prisma.user.findFirst({
      where: { email: { equals: user.email, mode: "insensitive" } },
    });
  }
  if (!dbUser || !dbUser.isActive || dbUser.role === "PATIENT") {
    return null;
  }

  const isOwner = dbUser.email === "doctor@bhagavaticlinic.in";
  const resolvedRole: UserRole = isOwner ? "SUPER_ADMIN" : dbUser.role;
  if (!requiresPrivilegedMfaEnrollment(resolvedRole)) {
    return null;
  }

  return {
    id: dbUser.id,
    authUserId: dbUser.authUserId,
    clinicId: dbUser.clinicId,
    firstName: dbUser.firstName,
    lastName: dbUser.lastName,
    email: dbUser.email,
    mobile: dbUser.mobile || "",
    role: resolvedRole,
    isDemo: false,
  };
});

/**
 * Enforces authentication (and optional role membership) inside Server Actions.
 */
export async function requireAuth(allowedRoles?: UserRole[]): Promise<AuthenticatedUser> {
  const user = await getCurrentUser();
  if (!user) {
    throw new Error("Unauthorized: Please sign in to continue.");
  }

  if (allowedRoles && allowedRoles.length > 0 && !allowedRoles.includes(user.role)) {
    throw new Error("Forbidden: You do not have permission to perform this action.");
  }

  return user;
}

/**
 * Enforces authentication and role access inside Server Component pages.
 */
export async function requirePageRole(
  allowedRoles?: UserRole[],
  redirectTo = "/"
): Promise<AuthenticatedUser> {
  const user = await getCurrentUser();
  if (!user) {
    const pendingEnroll = await getMfaEnrollmentUser();
    if (pendingEnroll) {
      redirect("/mfa-enroll");
    }
    redirect("/login");
  }

  if (allowedRoles && allowedRoles.length > 0 && !allowedRoles.includes(user.role)) {
    redirect(redirectTo);
  }

  return user;
}

export const ALL_STAFF_ROLES: UserRole[] = [
  "SUPER_ADMIN",
  "CLINIC_ADMIN",
  "DOCTOR",
  "RECEPTIONIST",
  "ACCOUNTANT",
  "LAB_TECHNICIAN",
  "PHARMACIST",
];

export const CLINICAL_ROLES: UserRole[] = [
  "SUPER_ADMIN",
  "CLINIC_ADMIN",
  "DOCTOR",
];

export const ADMIN_ROLES: UserRole[] = ["SUPER_ADMIN", "CLINIC_ADMIN"];
