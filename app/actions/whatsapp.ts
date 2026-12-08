"use server";

import { sendWhatsAppMessage, type WhatsAppTemplateName } from "@/lib/whatsapp/send";
import { assertWhatsAppConsent } from "@/lib/whatsapp/consent";
import { requirePermission } from "@/lib/permissions";
import { isComplianceSchemaEnabled } from "@/lib/feature-flags";
import { logAudit } from "@/lib/audit";
import { prisma } from "@/lib/prisma";

export async function getWhatsAppConsoleData() {
  await requirePermission("comm:read");

  const startOfMonth = new Date();
  startOfMonth.setDate(1);
  startOfMonth.setHours(0, 0, 0, 0);

  const [sentThisMonth, failedThisMonth, recentMessages] = await Promise.all([
    prisma.notification.count({
      where: { channel: "WHATSAPP", status: "SENT", createdAt: { gte: startOfMonth } },
    }),
    prisma.notification.count({
      where: { channel: "WHATSAPP", status: "FAILED", createdAt: { gte: startOfMonth } },
    }),
    prisma.notification.findMany({
      where: { channel: "WHATSAPP" },
      orderBy: { createdAt: "desc" },
      take: 15,
    }),
  ]);

  const configured = Boolean(
    process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID
  );

  return {
    configured,
    sentThisMonth,
    failedThisMonth,
    lastSentAt: recentMessages[0]?.sentAt
      ? recentMessages[0].sentAt.toISOString()
      : null,
    recentMessages: recentMessages.map((m) => ({
      id: m.id,
      recipient: m.recipient,
      template: m.template,
      status: m.status,
      createdAt: m.createdAt.toISOString(),
    })),
  };
}

export async function sendTestMessage(templateTitle: string) {
  await requirePermission("comm:send");

  if (process.env.NODE_ENV === "production" && !isComplianceSchemaEnabled()) {
    await logAudit("WHATSAPP_DISPATCH_BLOCKED", "Notification", "test", {
      templateTitle,
      reason: "Compliance schema disabled in production (COMPLIANCE_DB_MIGRATED=false)",
    });
    return {
      success: false,
      blocked: true,
      error:
        "Blocked: Compliance schema (COMPLIANCE_DB_MIGRATED=true) must be verified before outbound WhatsApp dispatch in production.",
    };
  }

  let template: WhatsAppTemplateName = "appointment_confirmation";
  let parameters = ["Test Patient", "Date/Time Placeholder", "Clinic"];

  if (
    templateTitle.toLowerCase().includes("reminder") ||
    templateTitle.toLowerCase().includes("follow-up")
  ) {
    template = "appointment_reminder";
    parameters = ["Test Patient", "Date/Time Placeholder"];
  } else if (templateTitle.toLowerCase().includes("prescription")) {
    template = "followup_notice";
    parameters = ["Test Patient", "Follow-up Notice"];
  }

  const configured = Boolean(
    process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID
  );
  if (!configured) {
    await logAudit("WHATSAPP_DRY_RUN_LOGGED", "Notification", template, {
      templateTitle,
      configured: false,
    });
    return {
      success: false,
      demo: true,
      error:
        "WhatsApp Cloud API credentials are not configured (Version 2 feature). Dry-run audited only; no external message was sent.",
    };
  }

  const result = await sendWhatsAppMessage({
    to: "+910000000000",
    template,
    parameters,
  });

  await prisma.notification.create({
    data: {
      recipient: "+910000000000",
      channel: "WHATSAPP",
      template,
      payload: { parameters, dryRun: true },
      status: result.success ? "SENT" : "FAILED",
      providerRef: result.messageId || null,
      sentAt: result.success ? new Date() : null,
    },
  });

  return result;
}

export async function sendFollowUpWhatsApp(followUpId: string) {
  await requirePermission("comm:send");

  const followUp = await prisma.followUp.findUnique({
    where: { id: followUpId },
    include: { patient: true },
  });

  if (!followUp) {
    return { success: false, blocked: true, error: "Follow-up not found" };
  }

  if (!isComplianceSchemaEnabled()) {
    await logAudit("WHATSAPP_DISPATCH_BLOCKED", "FollowUp", followUpId, {
      patientId: followUp.patientId,
      reason: "ConsentRecord schema not yet migrated (COMPLIANCE_DB_MIGRATED=false)",
    });
    return {
      success: false,
      blocked: true,
      error:
        "Blocked: Consent ledger (Migration 0001) must be applied before verifying patient WhatsApp opt-in consent.",
    };
  }

  let latestConsent: {
    consentType: string;
    status: string;
    noticeVersion: string;
    withdrawnAt: Date | null;
  } | null = null;

  try {
    const consentRows = await prisma.$queryRaw<
      {
        consentType: string;
        status: string;
        noticeVersion: string;
        withdrawnAt: Date | null;
      }[]
    >`
      SELECT "consentType", "status", "noticeVersion", "withdrawnAt"
      FROM "ConsentRecord"
      WHERE "patientId" = ${followUp.patientId}
        AND "consentType" = 'WHATSAPP_COMMUNICATION'
      ORDER BY "createdAt" DESC
      LIMIT 1
    `;
    latestConsent = consentRows[0] ?? null;
  } catch {
    await logAudit("WHATSAPP_DISPATCH_BLOCKED", "FollowUp", followUpId, {
      patientId: followUp.patientId,
      reason: "Consent lookup error (fail-closed)",
    });
    return {
      success: false,
      blocked: true,
      error:
        "Blocked: Unable to verify patient WhatsApp consent due to a database error.",
    };
  }

  const consentCheck = assertWhatsAppConsent(latestConsent);
  if (!consentCheck.allowed) {
    await logAudit("WHATSAPP_DISPATCH_BLOCKED", "FollowUp", followUpId, {
      patientId: followUp.patientId,
      consentStatus: consentCheck.status,
      noticeVersion: consentCheck.noticeVersion || "NONE",
    });

    await prisma.notification.create({
      data: {
        recipient: followUp.patient.mobile,
        channel: "WHATSAPP",
        template: "followup_notice",
        payload: {
          followUpId,
          blockedByConsent: true,
          consentStatus: consentCheck.status,
        },
        status: "CANCELLED_NO_CONSENT",
      },
    });

    return {
      success: false,
      blocked: true,
      error: `Blocked: ${consentCheck.reason}`,
    };
  }

  const configured = Boolean(
    process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID
  );
  if (!configured) {
    await logAudit("WHATSAPP_DISPATCH_BLOCKED", "FollowUp", followUpId, {
      patientId: followUp.patientId,
      reason: "Meta WhatsApp API credentials not configured (v2)",
      consentStatus: consentCheck.status,
      noticeVersion: consentCheck.noticeVersion,
    });
    return {
      success: false,
      blocked: true,
      error:
        "Consent verified, but live WhatsApp Cloud API is disabled until Version 2 credentials are configured (no message sent).",
    };
  }

  const patientName = `${followUp.patient.firstName} ${followUp.patient.lastName}`;
  const dueStr = followUp.dueAt.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

  const result = await sendWhatsAppMessage({
    to: followUp.patient.mobile,
    template: "followup_notice",
    parameters: [patientName, dueStr],
  });

  await prisma.notification.create({
    data: {
      recipient: followUp.patient.mobile,
      channel: "WHATSAPP",
      template: "followup_notice",
      payload: {
        followUpId,
        dueStr,
        noticeVersion: consentCheck.noticeVersion,
      },
      status: result.success ? "SENT" : "FAILED",
      providerRef: result.messageId || null,
      sentAt: result.success ? new Date() : null,
    },
  });

  await logAudit(
    result.success ? "WHATSAPP_DISPATCHED" : "WHATSAPP_DISPATCH_FAILED",
    "FollowUp",
    followUpId,
    {
      patientId: followUp.patientId,
      consentStatus: consentCheck.status,
      noticeVersion: consentCheck.noticeVersion,
      messageId: result.messageId || null,
    }
  );

  return result;
}
