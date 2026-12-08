/**
 * Synthetic-only staging database seed script.
 * SAFETY GUARD: Refuses to run unless ALLOW_SYNTHETIC_STAGING_SEED === "true".
 * Never run against production or copy real patient records.
 */

import { PrismaClient, UserRole } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  if (process.env.ALLOW_SYNTHETIC_STAGING_SEED !== "true") {
    throw new Error(
      "ABORTED: Set ALLOW_SYNTHETIC_STAGING_SEED=true only on an isolated staging database."
    );
  }

  console.log("Seeding isolated synthetic staging fixtures (Clinic A + Clinic B)...");

  const clinicA = await prisma.clinic.upsert({
    where: { id: "stg-clinic-a" },
    update: {},
    create: {
      id: "stg-clinic-a",
      name: "Staging Primary Clinic",
      phone: "+91 9000000100",
      email: "staging-admin@clinic-test.example",
      registrationNumber: "STG-CLINIC-001",
      gstin: "27STGAA0000A1Z5",
      timezone: "Asia/Kolkata",
      language: "en",
    },
  });

  const clinicB = await prisma.clinic.upsert({
    where: { id: "stg-clinic-b" },
    update: {},
    create: {
      id: "stg-clinic-b",
      name: "Staging Secondary Isolation Clinic",
      phone: "+91 9000000200",
      email: "other-clinic@clinic-test.example",
      registrationNumber: "STG-CLINIC-002",
      timezone: "Asia/Kolkata",
      language: "en",
    },
  });

  const branchA = await prisma.branch.upsert({
    where: { id: "stg-branch-a1" },
    update: {},
    create: {
      id: "stg-branch-a1",
      clinicId: clinicA.id,
      name: "Staging Main Branch",
      code: "STG-MAIN",
      city: "Pune",
      state: "Maharashtra",
    },
  });

  await prisma.branch.upsert({
    where: { id: "stg-branch-b1" },
    update: {},
    create: {
      id: "stg-branch-b1",
      clinicId: clinicB.id,
      name: "Clinic B Branch",
      code: "STG-B1",
      city: "Mumbai",
      state: "Maharashtra",
    },
  });

  const roles: { id: string; role: UserRole; email: string; clinicId: string; isActive?: boolean }[] = [
    { id: "stg-user-super", role: "SUPER_ADMIN", email: "stg.superadmin@clinic-test.example", clinicId: clinicA.id },
    { id: "stg-user-admin", role: "CLINIC_ADMIN", email: "stg.admin@clinic-test.example", clinicId: clinicA.id },
    { id: "stg-user-doctor", role: "DOCTOR", email: "stg.doctor@clinic-test.example", clinicId: clinicA.id },
    { id: "stg-user-recep", role: "RECEPTIONIST", email: "stg.receptionist@clinic-test.example", clinicId: clinicA.id },
    { id: "stg-user-pharm", role: "PHARMACIST", email: "stg.pharmacist@clinic-test.example", clinicId: clinicA.id },
    { id: "stg-user-lab", role: "LAB_TECHNICIAN", email: "stg.labtech@clinic-test.example", clinicId: clinicA.id },
    { id: "stg-user-acct", role: "ACCOUNTANT", email: "stg.accountant@clinic-test.example", clinicId: clinicA.id },
    { id: "stg-user-patient", role: "PATIENT", email: "stg.patient@clinic-test.example", clinicId: clinicA.id },
    { id: "stg-user-inactive", role: "RECEPTIONIST", email: "stg.inactive@clinic-test.example", clinicId: clinicA.id, isActive: false },
    { id: "stg-user-clinicb", role: "DOCTOR", email: "stg.clinicb@clinic-test.example", clinicId: clinicB.id },
  ];

  for (const r of roles) {
    await prisma.user.upsert({
      where: { email: r.email },
      update: {},
      create: {
        id: r.id,
        clinicId: r.clinicId,
        role: r.role,
        firstName: "Synthetic",
        lastName: r.role,
        email: r.email,
        isActive: r.isActive ?? true,
      },
    });
  }

  await prisma.doctor.upsert({
    where: { userId: "stg-user-doctor" },
    update: {},
    create: {
      id: "stg-doc-a1",
      userId: "stg-user-doctor",
      branchId: branchA.id,
      registrationNo: "STG-REG-1001",
      qualification: "B.H.M.S.",
      specialization: "Homeopathy",
      consultationFee: 500,
    },
  });

  // Synthetic Patients (Zero real PHI)
  const patients = [
    { id: "stg-pat-granted", num: "STG-P-001", first: "Synthetic", last: "OptIn", mobile: "+919000010001" },
    { id: "stg-pat-withdrawn", num: "STG-P-002", first: "Synthetic", last: "Withdrawn", mobile: "+919000010002" },
    { id: "stg-pat-missing", num: "STG-P-003", first: "Synthetic", last: "NoConsent", mobile: "+919000010003" },
  ];

  for (const pt of patients) {
    await prisma.patient.upsert({
      where: { clinicId_patientNumber: { clinicId: clinicA.id, patientNumber: pt.num } },
      update: {},
      create: {
        id: pt.id,
        clinicId: clinicA.id,
        patientNumber: pt.num,
        firstName: pt.first,
        lastName: pt.last,
        gender: "OTHER",
        mobile: pt.mobile,
      },
    });
  }

  // Synthetic expired vs valid medicine batches
  await prisma.inventoryItem.upsert({
    where: { id: "stg-inv-expired" },
    update: {},
    create: {
      id: "stg-inv-expired",
      clinicId: clinicA.id,
      branchId: branchA.id,
      medicineName: "Synthetic Expired Remedy",
      potency: "200C",
      manufacturer: "Synthetic Labs",
      batchNumber: "EXP-2024-01",
      quantity: 25,
      expiryDate: new Date("2024-01-01T00:00:00Z"),
      unitCost: 50,
    },
  });

  await prisma.inventoryItem.upsert({
    where: { id: "stg-inv-valid" },
    update: {},
    create: {
      id: "stg-inv-valid",
      clinicId: clinicA.id,
      branchId: branchA.id,
      medicineName: "Synthetic Active Remedy",
      potency: "200C",
      manufacturer: "Synthetic Labs",
      batchNumber: "ACT-2029-01",
      quantity: 50,
      expiryDate: new Date("2029-12-31T00:00:00Z"),
      unitCost: 50,
    },
  });

  // Synthetic consent records (only if ConsentRecord table exists from Migration 0001)
  if (process.env.COMPLIANCE_DB_MIGRATED === "true") {
    await prisma.$executeRaw`
      INSERT INTO "ConsentRecord" ("id", "clinicId", "patientId", "consentType", "noticeVersion", "status", "grantedAt")
      VALUES
        ('stg-con-1', ${clinicA.id}, 'stg-pat-granted', 'WHATSAPP_COMMUNICATION', '2026-stg-v1', 'GRANTED', NOW()),
        ('stg-con-2', ${clinicA.id}, 'stg-pat-withdrawn', 'WHATSAPP_COMMUNICATION', '2026-stg-v1', 'WITHDRAWN', NOW())
      ON CONFLICT ("id") DO NOTHING
    `;
  }

  console.log("Synthetic staging fixtures ready.");
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
