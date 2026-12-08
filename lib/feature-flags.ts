/**
 * Feature flags controlling un-migrated DB features and future regulated modules.
 * Compliance DB features stay gated until Migrations 0001 & 0002 are verified and
 * COMPLIANCE_DB_MIGRATED=true is set in environment configuration.
 */
export function isComplianceSchemaEnabled(): boolean {
  return process.env.COMPLIANCE_DB_MIGRATED === "true";
}

/**
 * Video teleconsultation MUST remain disabled until Telemedicine Practice
 * Guidelines, 2020 controls (doctor verification, explicit teleconsult consent,
 * Schedule X safeguards, emergency escalation, disabled recording) are verified.
 */
export function isVideoConsultationEnabled(): boolean {
  return false;
}

/**
 * AI Clinical Assistance remains disabled until CDSCO SaMD assessment and
 * human-in-the-loop doctor approval controls are completed.
 */
export function isAiClinicalEnabled(): boolean {
  return false;
}

/**
 * Online payment gateway processing remains disabled until RBI PA / signed
 * webhook verification / idempotency integration is completed.
 */
export function isOnlinePaymentsEnabled(): boolean {
  return false;
}
