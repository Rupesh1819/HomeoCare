/**
 * Pure Edge-safe route matcher defining which routes may load without an
 * authenticated Supabase session. Keep free of Prisma / Node-only imports so
 * middleware bundles cleanly for the Edge Runtime.
 */
export const PENDING_CLINIC_PLACEHOLDER = "PENDING CLINIC INPUT";

export function isPublicAppRoute(pathname: string): boolean {
  return (
    pathname === "/login" ||
    pathname.startsWith("/login/") ||
    pathname === "/auth" ||
    pathname.startsWith("/auth/") ||
    pathname === "/privacy-policy"
  );
}
