import type { UserRole } from "@prisma/client";
import { requireAuth, type AuthenticatedUser } from "@/lib/auth";

export type StaffRole = Exclude<UserRole, "PATIENT">;

export type Permission =
  | "dashboard:view"
  | "patient:read"
  | "patient:write"
  | "patient:archive"
  | "appointment:read"
  | "appointment:write"
  | "appointment:delete"
  | "vitals:read"
  | "vitals:write"
  | "clinical:read"
  | "clinical:write"
  | "clinical:amend"
  | "prescription:read"
  | "prescription:write"
  | "prescription:amend"
  | "prescription:delete"
  | "lab:catalog"
  | "lab:order_read"
  | "lab:order_write"
  | "lab:order_delete"
  | "report:read"
  | "report:write"
  | "billing:read"
  | "billing:write"
  | "billing:refund"
  | "billing:delete_draft"
  | "inventory:read"
  | "inventory:write"
  | "inventory:dispense"
  | "followup:read"
  | "followup:write"
  | "analytics:read"
  | "comm:read"
  | "comm:send"
  | "staff:read"
  | "staff:manage"
  | "audit:read"
  | "settings:read"
  | "settings:write"
  | "privacy:read"
  | "privacy:manage"
  | "backup:manage";

const ALL_STAFF_PERMISSIONS: Permission[] = [
  "dashboard:view",
  "patient:read",
  "patient:write",
  "appointment:read",
  "appointment:write",
  "appointment:delete",
  "vitals:read",
  "vitals:write",
  "clinical:read",
  "clinical:write",
  "clinical:amend",
  "prescription:read",
  "prescription:write",
  "prescription:amend",
  "prescription:delete",
  "lab:catalog",
  "lab:order_read",
  "lab:order_write",
  "report:read",
  "report:write",
  "billing:read",
  "billing:write",
  "billing:refund",
  "billing:delete_draft",
  "inventory:read",
  "inventory:write",
  "inventory:dispense",
  "followup:read",
  "followup:write",
  "analytics:read",
  "comm:read",
  "comm:send",
  "staff:read",
  "staff:manage",
  "audit:read",
  "settings:read",
  "settings:write",
  "privacy:read",
  "privacy:manage",
  "backup:manage",
];

const SUPER_ADMIN_ONLY_PERMISSIONS: Permission[] = [
  "patient:archive",
  "lab:order_delete",
];

export const ROLE_PERMISSIONS: Record<StaffRole, Permission[]> = {
  SUPER_ADMIN: [...ALL_STAFF_PERMISSIONS, ...SUPER_ADMIN_ONLY_PERMISSIONS],
  CLINIC_ADMIN: ALL_STAFF_PERMISSIONS,
  DOCTOR: [
    "dashboard:view",
    "patient:read",
    "patient:write",
    "appointment:read",
    "appointment:write",
    "appointment:delete",
    "vitals:read",
    "vitals:write",
    "clinical:read",
    "clinical:write",
    "clinical:amend",
    "prescription:read",
    "prescription:write",
    "prescription:amend",
    "prescription:delete",
    "lab:catalog",
    "lab:order_read",
    "lab:order_write",
    "report:read",
    "report:write",
    "billing:read",
    "billing:write",
    "inventory:read",
    "followup:read",
    "followup:write",
    "analytics:read",
    "comm:read",
    "comm:send",
    "staff:read",
    "settings:read",
    "privacy:read",
    "privacy:manage",
  ],
  RECEPTIONIST: [
    "dashboard:view",
    "patient:read",
    "patient:write",
    "appointment:read",
    "appointment:write",
    "appointment:delete",
    "vitals:read",
    "vitals:write",
    "prescription:read",
    "lab:order_read",
    "report:read",
    "report:write",
    "billing:read",
    "billing:write",
    "followup:read",
    "followup:write",
    "analytics:read",
    "comm:read",
    "comm:send",
    "staff:read",
    "settings:read",
    "privacy:read",
    "privacy:manage",
  ],
  ACCOUNTANT: [
    "dashboard:view",
    "patient:read",
    "appointment:read",
    "billing:read",
    "billing:write",
    "billing:refund",
    "billing:delete_draft",
    "followup:read",
    "analytics:read",
    "staff:read",
    "settings:read",
  ],
  LAB_TECHNICIAN: [
    "dashboard:view",
    "patient:read",
    "appointment:read",
    "lab:catalog",
    "lab:order_read",
    "lab:order_write",
    "report:read",
    "report:write",
    "settings:read",
  ],
  PHARMACIST: [
    "dashboard:view",
    "prescription:read",
    "inventory:read",
    "inventory:write",
    "inventory:dispense",
    "settings:read",
  ],
};

export function hasPermission(role: UserRole, permission: Permission): boolean {
  if (role === "PATIENT") return false;
  const perms = ROLE_PERMISSIONS[role];
  return Array.isArray(perms) && perms.includes(permission);
}

/**
 * Central Server-Action authorization gate. Never trusts client-supplied roles or IDs.
 */
export async function requirePermission(
  permission: Permission
): Promise<AuthenticatedUser> {
  const user = await requireAuth();
  if (!hasPermission(user.role, permission)) {
    throw new Error(
      `Forbidden: Role ${user.role} lacks permission "${permission}".`
    );
  }
  return user;
}
