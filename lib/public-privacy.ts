import { getPrimaryClinic } from "@/lib/clinic";
import { isComplianceSchemaEnabled } from "@/lib/feature-flags";
import { prisma } from "@/lib/prisma";
import { PENDING_CLINIC_PLACEHOLDER } from "@/lib/public-routes";

export type PublicPrivacyPolicyData = {
  clinicName: string;
  clinicAddress: string;
  grievanceOfficerName: string;
  grievanceOfficerEmail: string;
  grievanceOfficerPhone: string;
  publishedNotice: {
    version: string;
    title: string;
    summary: string;
    content: string;
    publishedAt: string | null;
  } | null;
  isDraft: boolean;
  complianceSchemaActive: boolean;
};

function cleanPublicField(value: string | null | undefined): string {
  const trimmed = (value ?? "").trim();
  return trimmed.length > 0 ? trimmed : PENDING_CLINIC_PLACEHOLDER;
}

function isConfiguredValue(value: string): boolean {
  return Boolean(value && !value.includes("PENDING CLINIC"));
}

export async function getPublicPrivacyPolicyData(): Promise<PublicPrivacyPolicyData> {
  const complianceSchemaActive = isComplianceSchemaEnabled();

  let clinicName = "Bhagwati Clinic";
  let clinicAddress = PENDING_CLINIC_PLACEHOLDER;
  let grievanceOfficerName = PENDING_CLINIC_PLACEHOLDER;
  let grievanceOfficerEmail = PENDING_CLINIC_PLACEHOLDER;
  let grievanceOfficerPhone = PENDING_CLINIC_PLACEHOLDER;
  let publishedNotice: PublicPrivacyPolicyData["publishedNotice"] = null;

  try {
    const clinic = await getPrimaryClinic();
    if (clinic) {
      clinicName = cleanPublicField(clinic.name);
      const primaryBranch = clinic.branches?.[0];
      const formattedAddress = [
        primaryBranch?.address,
        primaryBranch?.city,
        primaryBranch?.state,
        primaryBranch?.postalCode,
      ]
        .filter(Boolean)
        .join(", ");
      clinicAddress = cleanPublicField(formattedAddress);

      if (complianceSchemaActive) {
        const rows = await prisma.$queryRaw<
          {
            grievanceOfficerName: string | null;
            grievanceOfficerEmail: string | null;
            grievanceOfficerPhone: string | null;
          }[]
        >`
          SELECT "grievanceOfficerName", "grievanceOfficerEmail", "grievanceOfficerPhone"
          FROM "Clinic"
          WHERE "id" = ${clinic.id}
          LIMIT 1
        `;
        if (rows[0]) {
          grievanceOfficerName = cleanPublicField(rows[0].grievanceOfficerName);
          grievanceOfficerEmail = cleanPublicField(rows[0].grievanceOfficerEmail);
          grievanceOfficerPhone = cleanPublicField(rows[0].grievanceOfficerPhone);
        }

        const notices = await prisma.$queryRaw<
          {
            version: string;
            title: string;
            summary: string;
            content: string;
            publishedAt: Date | null;
          }[]
        >`
          SELECT "version", "title", "summary", "content", "publishedAt"
          FROM "PrivacyNotice"
          WHERE "clinicId" = ${clinic.id} AND "isActive" = true
          ORDER BY "publishedAt" DESC NULLS LAST, "createdAt" DESC
          LIMIT 1
        `;
        if (notices[0]) {
          publishedNotice = {
            version: notices[0].version,
            title: notices[0].title,
            summary: notices[0].summary,
            content: notices[0].content,
            publishedAt: notices[0].publishedAt
              ? new Date(notices[0].publishedAt).toISOString()
              : null,
          };
        }
      }
    }
  } catch {
    // Public policy page degrades gracefully without exposing internal DB errors.
  }

  const isDraft =
    !publishedNotice ||
    !isConfiguredValue(clinicAddress) ||
    !isConfiguredValue(grievanceOfficerName) ||
    !isConfiguredValue(grievanceOfficerEmail) ||
    !isConfiguredValue(grievanceOfficerPhone);

  return {
    clinicName,
    clinicAddress,
    grievanceOfficerName,
    grievanceOfficerEmail,
    grievanceOfficerPhone,
    publishedNotice,
    isDraft,
    complianceSchemaActive,
  };
}
