export type StoredWhatsAppConsent = {
  consentType: string;
  status: string;
  noticeVersion: string;
  withdrawnAt?: Date | string | null;
} | null;

export function assertWhatsAppConsent(consent: StoredWhatsAppConsent): {
  allowed: boolean;
  reason?: string;
  noticeVersion?: string;
  status: string;
} {
  if (!consent) {
    return {
      allowed: false,
      status: "MISSING",
      reason:
        "Patient has no recorded WHATSAPP_COMMUNICATION opt-in consent.",
    };
  }

  if (consent.consentType !== "WHATSAPP_COMMUNICATION") {
    return {
      allowed: false,
      status: consent.status,
      noticeVersion: consent.noticeVersion,
      reason: "Consent record is not for WHATSAPP_COMMUNICATION.",
    };
  }

  if (consent.status === "WITHDRAWN" || consent.withdrawnAt) {
    return {
      allowed: false,
      status: "WITHDRAWN",
      noticeVersion: consent.noticeVersion,
      reason: "Patient withdrew WhatsApp communication consent.",
    };
  }

  if (consent.status !== "GRANTED") {
    return {
      allowed: false,
      status: consent.status,
      noticeVersion: consent.noticeVersion,
      reason: `WhatsApp consent status is "${consent.status}" (GRANTED required).`,
    };
  }

  return {
    allowed: true,
    status: "GRANTED",
    noticeVersion: consent.noticeVersion,
  };
}
