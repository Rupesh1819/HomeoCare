"use server";

import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { logAudit } from "@/lib/audit";
import { requirePermission } from "@/lib/permissions";
import { createAdminClient } from "@/lib/supabase/server";
import { getPrimaryBranch, getPrimaryClinic } from "@/lib/clinic";
import { staffInviteSchema } from "@/lib/validation";
import { checkRateLimit } from "@/lib/rate-limit";

export async function getStaff() {
  await requirePermission("staff:read");
  const staffUsers = await prisma.user.findMany({
    where: {
      role: { not: "PATIENT" },
      isActive: true,
    },
    include: {
      doctor: true,
    },
    orderBy: { createdAt: "desc" },
  });

  const roleNames: Record<string, string> = {
    SUPER_ADMIN: "Super Admin",
    CLINIC_ADMIN: "Clinic Admin",
    DOCTOR: "Doctor",
    RECEPTIONIST: "Receptionist",
    ACCOUNTANT: "Accountant",
    LAB_TECHNICIAN: "Lab Assistant",
    PHARMACIST: "Pharmacist",
  };

  let recentActiveCount = 0;
  const formattedStaff = staffUsers.map((u) => {
    const isRecent =
      Boolean(u.lastLoginAt) &&
      Date.now() - u.lastLoginAt!.getTime() < 15 * 60 * 1000;
    if (isRecent) recentActiveCount += 1;
    const status = isRecent ? "Online" : "Offline";

    return {
      id: u.id,
      firstName: u.firstName,
      lastName: u.lastName,
      email: u.email,
      mobile: u.mobile || "",
      name: `${u.firstName} ${u.lastName}`,
      role: roleNames[u.role] || u.role,
      rawRole: u.role,
      specialty: u.doctor?.specialization || "Staff Member",
      registrationNo: u.doctor?.registrationNo || "",
      status,
      initials: `${u.firstName[0] || ""}${u.lastName[0] || ""}`.toUpperCase() || "ST",
    };
  });

  // Calculate statistics
  const totalStaff = await prisma.user.count({
    where: { role: { not: "PATIENT" }, isActive: true },
  });
  
  const activeDoctors = await prisma.user.count({
    where: { role: "DOCTOR", isActive: true },
  });

  const rolesConfigured = Object.keys(roleNames).length;

  return {
    staff: formattedStaff,
    stats: {
      totalStaff,
      activeDoctors,
      rolesConfigured,
      activeSessions: recentActiveCount,
    },
  };
}

export async function updateStaff(data: {
  id: string;
  firstName: string;
  lastName: string;
  mobile: string;
  role: string;
  specialization?: string;
  registrationNo?: string;
}) {
  const currentUser = await requirePermission("staff:manage");
  const user = await prisma.user.findUnique({
    where: { id: data.id },
    include: { doctor: true },
  });

  if (!user) {
    return { success: false, error: "Staff member not found" };
  }

  if (
    (user.role === "SUPER_ADMIN" || user.email === "doctor@bhagavaticlinic.in") &&
    currentUser.role !== "SUPER_ADMIN"
  ) {
    return {
      success: false,
      error: "Forbidden: Only a Super Admin can modify a Super Admin account.",
    };
  }

  // Ensure role exists
  if (!["CLINIC_ADMIN", "DOCTOR", "RECEPTIONIST", "ACCOUNTANT", "LAB_TECHNICIAN", "PHARMACIST"].includes(data.role)) {
    return { success: false, error: "Invalid role selected" };
  }

  try {
    // Update user details
    await prisma.user.update({
      where: { id: data.id },
      data: {
        firstName: data.firstName,
        lastName: data.lastName,
        mobile: data.mobile,
        role: data.role as any,
      },
    });

    await logAudit("STAFF_EDITED", "User", data.id, { role: data.role, name: `${data.firstName} ${data.lastName}` });

    // Handle Doctor specific details
    if (data.role === "DOCTOR") {
      if (user.doctor) {
        // Update existing doctor profile
        await prisma.doctor.update({
          where: { userId: data.id },
          data: {
            specialization: data.specialization || "General Practitioner",
            ...(data.registrationNo ? { registrationNo: data.registrationNo } : {}),
          },
        });
      } else {
        // Promote to doctor (create profile)
        const branch = await prisma.branch.findFirst({
          where: { clinicId: user.clinicId }
        });
        
        if (!branch) {
          throw new Error("No branch found for the clinic to assign the doctor to.");
        }

        await prisma.doctor.create({
          data: {
            userId: data.id,
            branchId: branch.id,
            specialization: data.specialization || "General Practitioner",
            registrationNo: data.registrationNo || `REG-${Date.now()}`,
            consultationFee: 500, // Default fee
          },
        });
      }
    }

    revalidatePath("/staff");
    return { success: true };
  } catch (error: any) {
    console.error("Staff update error:", error);
    return { success: false, error: error.message || "Failed to update staff member" };
  }
}

export async function inviteStaff(formData: FormData) {
  const currentUser = await requirePermission("staff:manage");
  const rate = await checkRateLimit("invite", currentUser.id, 10, 15 * 60 * 1000, {
    failClosed: true,
  });
  if (!rate.allowed) {
    return {
      success: false,
      error: `Staff invite rate limit reached. Try again in ${rate.retryAfterSec}s.`,
    };
  }
  const parsed = staffInviteSchema.safeParse({
    firstName: String(formData.get("firstName") || ""),
    lastName: String(formData.get("lastName") || ""),
    email: String(formData.get("email") || ""),
    password: String(formData.get("password") || ""),
    role: String(formData.get("role") || ""),
    specialty: String(formData.get("specialty") || "") || undefined,
  });

  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || "Invalid staff invite input.",
    };
  }

  const { firstName, lastName, email, password, role, specialty } = parsed.data;

  // Get primary clinic and branch for assignment
  const clinic = await getPrimaryClinic(prisma, currentUser.clinicId);
  const branch = clinic ? await getPrimaryBranch(clinic.id) : null;

  if (!clinic || !branch) {
    return { success: false, error: "System not fully initialized (missing Clinic/Branch)" };
  }

  let createdAuthUserId: string | null = null;
  const supabase = await createAdminClient();
  try {
    // 1. Create User in Supabase Auth
    const { data: authData, error: authError } = await supabase.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: {
        first_name: firstName,
        last_name: lastName,
        role,
      },
    });

    if (authError) {
      console.error("Supabase Auth Error:", authError);
      return { success: false, error: authError.message };
    }

    if (!authData.user) {
      return { success: false, error: "Failed to create user in Auth provider" };
    }
    createdAuthUserId = authData.user.id;

    // 2. Insert User into Prisma
    const createdUserId = await prisma.$transaction(async (tx) => {
      const newUser = await tx.user.create({
        data: {
          id: authData.user.id, // match Supabase UUID
          authUserId: authData.user.id,
          clinicId: clinic.id,
          role,
          firstName,
          lastName,
          email,
          isActive: true,
        },
      });

      // 3. If DOCTOR, insert Doctor record
      if (role === "DOCTOR") {
        await tx.doctor.create({
          data: {
            userId: newUser.id,
            branchId: branch.id,
            registrationNo: `REG-${Date.now()}`,
            specialization: specialty || "General Practitioner",
            consultationFee: 500,
          },
        });
      }

      return newUser.id;
    });

    await logAudit("STAFF_INVITED", "User", createdUserId, { role, email, name: `${firstName} ${lastName}` });

    revalidatePath("/staff");
    return {
      success: true,
      message: `${firstName} ${lastName} (${role}) invited successfully. Share credentials via a secure channel.`,
    };
  } catch (error: any) {
    if (createdAuthUserId) {
      await supabase.auth.admin.deleteUser(createdAuthUserId).catch(() => {});
    }
    console.error("Staff invite error:", error);
    return { success: false, error: error.message || "An unexpected error occurred" };
  }
}

export async function deleteStaff(userId: string) {
  const currentUser = await requirePermission("staff:manage");
  if (userId === currentUser.id) {
    return { success: false, error: "You cannot revoke your own active account." };
  }
  if (!userId) {
    return { success: false, error: "No user ID provided" };
  }

  try {
    // Retrieve the user to find their authUserId (since seeded users use CUIDs for the main ID)
    const dbUser = await prisma.user.findUnique({ where: { id: userId } });
    if (!dbUser || dbUser.clinicId !== currentUser.clinicId) {
      return { success: false, error: "User not found in your clinic" };
    }

    if (
      (dbUser.role === "SUPER_ADMIN" || dbUser.email === "doctor@bhagavaticlinic.in") &&
      currentUser.role !== "SUPER_ADMIN"
    ) {
      return {
        success: false,
        error: "Forbidden: Only a Super Admin can revoke a Super Admin account.",
      };
    }

    const authId = dbUser.authUserId || userId;

    const supabase = await createAdminClient();

    // 1. Permanently delete from Supabase Auth to revoke login access
    const { error: authError } = await supabase.auth.admin.deleteUser(authId);
    if (authError) {
      console.error("Failed to delete user in Supabase Auth:", authError);
      // We continue to soft-delete in Prisma even if Auth fails (e.g. they might already be deleted in Auth)
    }

    // 2. Soft-delete in Prisma (preserves historical data)
    await prisma.user.update({
      where: { id: userId },
      data: { isActive: false },
    });

    await logAudit("STAFF_DELETED", "User", userId, { role: dbUser.role, email: dbUser.email });

    revalidatePath("/staff");
    return { success: true, message: "Staff member access permanently revoked and removed from active list." };
  } catch (error: any) {
    console.error("Staff delete error:", error);
    return { success: false, error: error.message || "An unexpected error occurred" };
  }
}
