import { redirect } from "next/navigation";
import { getCurrentUser, getMfaEnrollmentUser } from "@/lib/auth";
import { MfaEnrollClient } from "./MfaEnrollClient";

export default async function MfaEnrollPage() {
  const activeUser = await getCurrentUser();
  if (activeUser) {
    redirect("/");
  }

  const pendingUser = await getMfaEnrollmentUser();
  if (!pendingUser) {
    redirect("/login");
  }

  return (
    <MfaEnrollClient
      userName={`${pendingUser.firstName} ${pendingUser.lastName}`}
      userRole={pendingUser.role}
    />
  );
}
