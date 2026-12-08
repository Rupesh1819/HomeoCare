"use server";

import { createClient } from "@/lib/supabase/server";
import { getCurrentUser, getMfaEnrollmentUser, isSupabaseConfigured, requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getRequestClientKey, logSecurityEvent } from "@/lib/audit";
import { checkRateLimit } from "@/lib/rate-limit";

export async function login(
  formData: FormData
): Promise<{
  error?: string;
  success?: boolean;
  mfaRequired?: boolean;
  factorId?: string;
}> {
  const email = (formData.get("email") as string)?.trim().toLowerCase();
  const password = formData.get("password") as string;

  if (!email || !password) {
    return { error: "Email and password are required." };
  }

  const clientKey = await getRequestClientKey();
  const rate = await checkRateLimit("login", `${clientKey}:${email}`, 5, 15 * 60 * 1000, {
    failClosed: true,
  });
  if (!rate.allowed) {
    await logSecurityEvent("LOGIN_RATE_LIMITED", email, {
      retryAfterSec: rate.retryAfterSec,
      unavailable: Boolean(rate.unavailable),
    });
    return {
      error: rate.unavailable
        ? "Login throttling service is temporarily unavailable. Please retry shortly."
        : `Too many login attempts. Please retry in ${rate.retryAfterSec} seconds.`,
    };
  }

  if (!isSupabaseConfigured()) {
    if (process.env.NODE_ENV === "production") {
      return { error: "Authentication service is not configured for production." };
    }
    return { success: true };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error) {
    await logSecurityEvent("LOGIN_FAILED", email, { reason: error.message });
    return { error: error.message };
  }

  if (data.user) {
    try {
      const dbUser = await prisma.user.findFirst({
        where: {
          OR: [
            { authUserId: data.user.id },
            { email: { equals: email, mode: "insensitive" } },
          ],
        },
      });

      if (!dbUser || !dbUser.isActive || dbUser.role === "PATIENT") {
        await supabase.auth.signOut();
        await logSecurityEvent("LOGIN_FAILED", email, {
          reason: "Inactive or unauthorized role",
        });
        return { error: "Your clinic account is inactive or not authorized." };
      }

      await prisma.user.update({
        where: { id: dbUser.id },
        data: {
          authUserId: dbUser.authUserId || data.user.id,
          lastLoginAt: new Date(),
        },
      });
    } catch (err) {
      console.error("[auth] Failed updating login timestamp:", err);
    }
  }

  // Check if user has verified TOTP MFA factors requiring AAL2 challenge
  try {
    const { data: aalData } =
      await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (
      aalData &&
      aalData.nextLevel === "aal2" &&
      aalData.currentLevel !== "aal2"
    ) {
      const { data: factorData } = await supabase.auth.mfa.listFactors();
      const verifiedTotp = factorData?.totp?.find((f) => f.status === "verified");
      if (verifiedTotp) {
        return {
          mfaRequired: true,
          factorId: verifiedTotp.id,
        };
      }
    }
  } catch (err) {
    console.error("[auth] MFA level inspection skipped:", err);
  }

  await logSecurityEvent("LOGIN_SUCCESS", email);
  return { success: true };
}

export async function getPendingMfaChallenge(): Promise<{
  required: boolean;
  factorId?: string;
}> {
  if (!isSupabaseConfigured()) return { required: false };
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { required: false };

  const { data: aalData } =
    await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aalData?.nextLevel === "aal2" && aalData.currentLevel !== "aal2") {
    const { data: factorData } = await supabase.auth.mfa.listFactors();
    const verifiedTotp = factorData?.totp?.find((f) => f.status === "verified");
    if (verifiedTotp) {
      return { required: true, factorId: verifiedTotp.id };
    }
  }
  return { required: false };
}

export async function verifyLoginMfa(
  factorId: string,
  code: string
): Promise<{ success?: boolean; error?: string }> {
  if (!factorId || !/^\d{6}$/.test(code.trim())) {
    return { error: "Enter a valid 6-digit authenticator code." };
  }

  const clientKey = await getRequestClientKey();
  const rate = await checkRateLimit("mfa", clientKey, 8, 10 * 60 * 1000, {
    failClosed: true,
  });
  if (!rate.allowed) {
    return {
      error: rate.unavailable
        ? "Verification service temporarily unavailable."
        : `Too many verification attempts. Try again in ${rate.retryAfterSec}s.`,
    };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.mfa.challengeAndVerify({
    factorId,
    code: code.trim(),
  });

  if (error) {
    await logSecurityEvent("LOGIN_FAILED", factorId, { reason: `MFA: ${error.message}` });
    return { error: error.message };
  }

  const user = await getCurrentUser();
  await logSecurityEvent("MFA_VERIFIED", user?.email || factorId);
  return { success: true };
}

export async function getMfaStatus() {
  const current = (await getCurrentUser()) || (await getMfaEnrollmentUser());
  if (!current) {
    throw new Error("Unauthorized: Please sign in to continue.");
  }
  if (!isSupabaseConfigured()) {
    return {
      configured: false,
      enabled: false,
      factors: [] as { id: string; friendlyName: string; status: string }[],
      recommendedForRole:
        current.role === "SUPER_ADMIN" ||
        current.role === "CLINIC_ADMIN" ||
        current.role === "DOCTOR",
    };
  }

  const supabase = await createClient();
  const { data } = await supabase.auth.mfa.listFactors();
  const totp = (data?.totp || []).map((f) => ({
    id: f.id,
    friendlyName: f.friendly_name || "Authenticator App",
    status: f.status,
  }));

  return {
    configured: true,
    enabled: totp.some((f) => f.status === "verified"),
    factors: totp,
    recommendedForRole:
      current.role === "SUPER_ADMIN" ||
      current.role === "CLINIC_ADMIN" ||
      current.role === "DOCTOR",
  };
}

export async function enrollMfaTotp(friendlyName = "Clinic Authenticator") {
  const user = (await getCurrentUser()) || (await getMfaEnrollmentUser());
  if (!user) {
    throw new Error("Unauthorized: Please sign in to continue.");
  }
  if (!isSupabaseConfigured()) {
    return { success: false, error: "Supabase Auth is not configured." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: "totp",
    friendlyName,
  });

  if (error || !data) {
    return { success: false, error: error?.message || "Failed to initialize MFA." };
  }

  await logSecurityEvent("MFA_ENROLLED", user.email, { factorId: data.id });
  return {
    success: true,
    factorId: data.id,
    qrCode: data.totp.qr_code,
    secret: data.totp.secret,
  };
}

export async function verifyMfaEnrollment(factorId: string, code: string) {
  const user = (await getCurrentUser()) || (await getMfaEnrollmentUser());
  if (!user) {
    throw new Error("Unauthorized: Please sign in to continue.");
  }
  if (!factorId || !/^\d{6}$/.test(code.trim())) {
    return { success: false, error: "Enter a valid 6-digit code from your authenticator app." };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.mfa.challengeAndVerify({
    factorId,
    code: code.trim(),
  });

  if (error) {
    return { success: false, error: error.message };
  }

  await logSecurityEvent("MFA_VERIFIED", user.email, { factorId, enrollment: true });
  return { success: true };
}

export async function unenrollMfaFactor(factorId: string) {
  const user = await requireAuth();
  const supabase = await createClient();
  const { error } = await supabase.auth.mfa.unenroll({ factorId });
  if (error) {
    return { success: false, error: error.message };
  }

  await logSecurityEvent("MFA_UNENROLLED", user.email, { factorId });
  return { success: true };
}

export async function logout() {
  const user = await getCurrentUser().catch(() => null);
  if (user) {
    await logSecurityEvent("LOGOUT", user.email);
  }
  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    await supabase.auth.signOut();
  }
  return { success: true };
}

export async function requestPasswordReset(
  email: string
): Promise<{ success: boolean; message: string }> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) {
    return { success: false, message: "Please enter your email address." };
  }

  const clientKey = await getRequestClientKey();
  const rate = await checkRateLimit("reset", `${clientKey}:${normalized}`, 3, 15 * 60 * 1000, {
    failClosed: true,
  });
  if (!rate.allowed) {
    return {
      success: false,
      message: rate.unavailable
        ? "Password reset throttling service temporarily unavailable."
        : `Too many reset requests. Retry in ${rate.retryAfterSec}s.`,
    };
  }

  await logSecurityEvent("PASSWORD_RESET_REQUESTED", normalized);

  if (!isSupabaseConfigured()) {
    if (process.env.NODE_ENV === "production") {
      return { success: false, message: "Authentication service is not configured." };
    }
    return {
      success: true,
      message: "[Demo Mode] Password reset email simulated for " + normalized,
    };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(normalized);

  if (error) {
    return { success: false, message: error.message };
  }

  return {
    success: true,
    message: "If an account exists for that email, a reset link has been sent.",
  };
}
