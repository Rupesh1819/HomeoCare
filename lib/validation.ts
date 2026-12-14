import { z } from "zod";

const optionalEmail = z
  .string()
  .trim()
  .optional()
  .refine((v) => !v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), {
    message: "Invalid email address format.",
  });

const optionalDateStr = z
  .string()
  .trim()
  .optional()
  .refine((v) => !v || !isNaN(new Date(v).getTime()), {
    message: "Invalid date value.",
  });

export const createPatientSchema = z.object({
  firstName: z.string().trim().min(1, "First name is required.").max(80),
  lastName: z.string().trim().min(1, "Last name is required.").max(80),
  gender: z.enum(["MALE", "FEMALE", "OTHER", "UNDISCLOSED"]).default("OTHER"),
  mobile: z
    .string()
    .trim()
    .min(7, "Enter a valid mobile number.")
    .max(20)
    .regex(/^[+\d][\d\s-]{6,19}$/, "Enter a valid mobile number."),
  email: optionalEmail,
  dateOfBirth: optionalDateStr,
  chiefComplaint: z.string().trim().max(500).optional(),
  symptoms: z.string().trim().max(1000).optional(),
  disease: z.string().trim().max(250).optional(),
  address: z.string().trim().max(300).optional(),
  city: z.string().trim().max(100).optional(),
  state: z.string().trim().max(100).optional(),
  country: z.string().trim().max(100).optional(),
  allergyHistory: z.string().trim().max(500).optional(),
  familyHistory: z.string().trim().max(500).optional(),
  previousTreatments: z.string().trim().max(500).optional(),
  emergencyName: z.string().trim().max(120).optional(),
  emergencyRelation: z.string().trim().max(80).optional(),
  emergencyMobile: z
    .string()
    .trim()
    .optional()
    .refine((v) => !v || /^[+\d][\d\s-]{6,19}$/.test(v), {
      message: "Invalid emergency mobile number.",
    }),
  vitals: z
    .object({
      bp: z
        .string()
        .trim()
        .max(20)
        .optional()
        .refine((v) => !v || /^\d{2,3}\s*\/\s*\d{2,3}$/.test(v), {
          message: "Blood pressure must be in Systolic/Diastolic format (e.g. 120/80).",
        }),
      heartRate: z.number().int().min(20).max(280).nullable().optional(),
      weight: z.number().min(0.5).max(500).nullable().optional(),
      temperature: z.number().min(85).max(115).nullable().optional(),
    })
    .optional(),
});

export const updatePatientSchema = z.object({
  firstName: z.string().trim().min(1).max(80).optional(),
  lastName: z.string().trim().min(1).max(80).optional(),
  gender: z.enum(["MALE", "FEMALE", "OTHER", "UNDISCLOSED"]).optional(),
  mobile: z
    .string()
    .trim()
    .regex(/^[+\d][\d\s-]{6,19}$/, "Enter a valid mobile number.")
    .optional(),
  email: optionalEmail,
  dateOfBirth: z
    .union([z.date(), z.string()])
    .optional()
    .transform((v) => {
      if (!v) return undefined;
      const d = v instanceof Date ? v : new Date(v);
      if (isNaN(d.getTime())) throw new Error("Invalid date of birth.");
      return d;
    }),
  address: z.string().trim().max(300).optional(),
  city: z.string().trim().max(100).optional(),
  state: z.string().trim().max(100).optional(),
  country: z.string().trim().max(100).optional(),
  chiefComplaint: z.string().trim().max(500).optional(),
  disease: z.string().trim().max(250).optional(),
  symptoms: z.string().trim().max(1000).optional(),
  allergyHistory: z.string().trim().max(500).optional(),
  familyHistory: z.string().trim().max(500).optional(),
  previousTreatments: z.string().trim().max(500).optional(),
  emergencyName: z.string().trim().max(120).optional(),
  emergencyRelation: z.string().trim().max(80).optional(),
  emergencyMobile: z
    .string()
    .trim()
    .optional()
    .refine((v) => !v || /^[+\d][\d\s-]{6,19}$/.test(v), {
      message: "Invalid emergency mobile number.",
    }),
  vitals: z
    .object({
      bp: z
        .string()
        .trim()
        .max(20)
        .optional()
        .refine((v) => !v || /^\d{2,3}\s*\/\s*\d{2,3}$/.test(v), {
          message: "Blood pressure must be in Systolic/Diastolic format (e.g. 120/80).",
        }),
      heartRate: z.number().int().min(20).max(280).nullable().optional(),
      weight: z.number().min(0.5).max(500).nullable().optional(),
      temperature: z.number().min(85).max(115).nullable().optional(),
    })
    .optional(),
});

export const vitalsSchema = z.object({
  patientId: z.string().trim().min(1, "Patient ID is required."),
  bp: z
    .string()
    .trim()
    .max(20)
    .optional()
    .refine((v) => !v || /^\d{2,3}\s*\/\s*\d{2,3}$/.test(v), {
      message: "Blood pressure must be in Systolic/Diastolic format (e.g. 120/80).",
    }),
  heartRate: z.number().int().min(20).max(280).nullable(),
  weight: z.number().min(0.5).max(500).nullable(),
  temperature: z.number().min(85).max(115).nullable(),
});

export const labTestCreateSchema = z.object({
  name: z.string().trim().min(1, "Test name is required.").max(150),
  category: z.string().trim().min(1).max(80).default("Blood Tests"),
  price: z.number().min(0, "Price cannot be negative.").max(500000),
  description: z.string().trim().max(500).optional(),
  active: z.boolean().optional(),
});

export const labTestUpdateSchema = z.object({
  name: z.string().trim().min(1).max(150).optional(),
  category: z.string().trim().min(1).max(80).optional(),
  price: z.number().min(0, "Price cannot be negative.").max(500000).optional(),
  description: z.string().trim().max(500).optional(),
  active: z.boolean().optional(),
});

export const inventoryCreateSchema = z.object({
  medicineName: z.string().trim().min(1, "Medicine name is required.").max(150),
  potency: z.string().trim().max(50).default(""),
  manufacturer: z.string().trim().max(120).default(""),
  batchNumber: z.string().trim().min(1, "Batch number is required.").max(80),
  quantity: z.number().int().min(0, "Quantity cannot be negative.").max(1000000),
  reorderLevel: z.number().int().min(0).max(100000).default(10),
  expiryDate: z.string().refine((v) => !isNaN(new Date(v).getTime()), {
    message: "Invalid expiry date.",
  }),
  unitCost: z.number().min(0, "Unit cost cannot be negative.").max(1000000),
});

export const inventoryUpdateSchema = z.object({
  medicineName: z.string().trim().min(1).max(150).optional(),
  potency: z.string().trim().max(50).optional(),
  manufacturer: z.string().trim().max(120).optional(),
  batchNumber: z.string().trim().min(1).max(80).optional(),
  reorderLevel: z.number().int().min(0).max(100000).optional(),
  expiryDate: optionalDateStr,
  unitCost: z.number().min(0).max(1000000).optional(),
});

export const staffInviteSchema = z.object({
  firstName: z.string().trim().min(1, "First name is required.").max(80),
  lastName: z.string().trim().min(1, "Last name is required.").max(80),
  email: z.string().trim().toLowerCase().email("Invalid email address."),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters long.")
    .max(128),
  role: z.enum([
    "CLINIC_ADMIN",
    "DOCTOR",
    "RECEPTIONIST",
    "ACCOUNTANT",
    "LAB_TECHNICIAN",
    "PHARMACIST",
  ]),
  specialty: z.string().trim().max(120).optional(),
});
