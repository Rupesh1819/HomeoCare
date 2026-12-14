"use server";

import { headers } from "next/headers";
import { after } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { getPrimaryClinic } from "@/lib/clinic";

async function getRequestMetadata(): Promise<{
  ipAddress?: string;
  userAgent?: string;
}> {
  try {
    const hdrs = await headers();
    const forwarded = hdrs.get("x-forwarded-for");
    const ip =
      forwarded?.split(",")[0]?.trim() || hdrs.get("x-real-ip") || undefined;
    const ua = hdrs.get("user-agent")?.slice(0, 300) || undefined;
    return { ipAddress: ip, userAgent: ua };
  } catch {
    return {};
  }
}

async function resolveAuditContext() {
  const [currentUser, reqMeta] = await Promise.all([
    getCurrentUser(),
    getRequestMetadata(),
  ]);
  const clinicId =
    currentUser?.clinicId || (await getPrimaryClinic(prisma))?.id || null;
  return { currentUser, reqMeta, clinicId };
}

export async function logAudit(
  action: string,
  entity: string,
  entityId?: string,
  metadata?: Record<string, any>
) {
  try {
    const { currentUser, reqMeta, clinicId } = await resolveAuditContext();
    if (!clinicId) return;

    await prisma.auditLog.create({
      data: {
        clinicId,
        userId: currentUser?.id || null,
        action,
        entity,
        entityId: entityId || undefined,
        metadata: metadata || undefined,
        ipAddress: reqMeta.ipAddress,
        userAgent: reqMeta.userAgent,
      },
    });
  } catch (err) {
    // Audit logging should never crash the main operation
    console.error("Audit log error:", err);
  }
}

/**
 * Records read-path audit events after the response is flushed so UI reads
 * do not block on an AuditLog database INSERT.
 */
export async function logAuditNonBlocking(
  action: string,
  entity: string,
  entityId?: string,
  metadata?: Record<string, any>
) {
  try {
    const { currentUser, reqMeta, clinicId } = await resolveAuditContext();
    if (!clinicId) return;

    const writeAudit = async () => {
      try {
        await prisma.auditLog.create({
          data: {
            clinicId,
            userId: currentUser?.id || null,
            action,
            entity,
            entityId: entityId || undefined,
            metadata: metadata || undefined,
            ipAddress: reqMeta.ipAddress,
            userAgent: reqMeta.userAgent,
          },
        });
      } catch (err) {
        console.error("Audit log error:", err);
      }
    };

    try {
      after(writeAudit);
    } catch {
      void writeAudit();
    }
  } catch (err) {
    console.error("Audit log setup error:", err);
  }
}

export async function logSecurityEvent(
  action:
    | "LOGIN_SUCCESS"
    | "LOGIN_FAILED"
    | "LOGIN_RATE_LIMITED"
    | "LOGOUT"
    | "PASSWORD_RESET_REQUESTED"
    | "MFA_ENROLLED"
    | "MFA_VERIFIED"
    | "MFA_UNENROLLED",
  emailOrUserId: string,
  metadata?: Record<string, any>
) {
  try {
    const [currentUser, reqMeta, clinic] = await Promise.all([
      getCurrentUser().catch(() => null),
      getRequestMetadata(),
      getPrimaryClinic(prisma),
    ]);
    if (!clinic) return;

    await prisma.auditLog.create({
      data: {
        clinicId: currentUser?.clinicId || clinic.id,
        userId: currentUser?.id || null,
        action,
        entity: "AuthSession",
        entityId: emailOrUserId.slice(0, 120),
        metadata: {
          ...metadata,
          subject: emailOrUserId.slice(0, 120),
        },
        ipAddress: reqMeta.ipAddress,
        userAgent: reqMeta.userAgent,
      },
    });
  } catch (err) {
    console.error("Security audit log error:", err);
  }
}

export async function getRequestClientKey(fallback = "local"): Promise<string> {
  const { ipAddress } = await getRequestMetadata();
  return ipAddress || fallback;
}
