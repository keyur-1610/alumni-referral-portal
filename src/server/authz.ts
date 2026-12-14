import { redirect } from "next/navigation";
import type { Role } from "@/generated/prisma/enums";
import { db, type DbClient } from "@/lib/db";

export type CurrentUser = { id: string; email: string; role: Role | null };

export class AuthzError extends Error {
  constructor(
    readonly code: "UNAUTHENTICATED" | "FORBIDDEN",
    message = code === "UNAUTHENTICATED" ? "Please sign in." : "You do not have access to this.",
  ) {
    super(message);
    this.name = "AuthzError";
  }
}

/** The signed-in user, read fresh from the database on every request. */
export async function getCurrentUser(): Promise<CurrentUser | null> {
  // Imported lazily so unit tests of services never load Auth.js.
  const { auth } = await import("@/auth");
  const session = await auth();
  const user = session?.user;
  if (!user?.id || !user.email) return null;
  return { id: user.id, email: user.email, role: user.role };
}

/** Throws unless `user` is signed in and has one of `roles` (any role if empty). */
export function assertRole(user: CurrentUser | null, roles: readonly Role[] = []): CurrentUser {
  if (!user) throw new AuthzError("UNAUTHENTICATED");
  if (roles.length > 0 && (!user.role || !roles.includes(user.role))) {
    throw new AuthzError("FORBIDDEN");
  }
  return user;
}

export async function isApprovedAlumni(userId: string, client: DbClient = db): Promise<boolean> {
  const approved = await client.verificationRequest.findFirst({
    where: { userId, status: "APPROVED", user: { role: "ALUMNI", deletedAt: null } },
    select: { id: true },
  });
  return approved !== null;
}

/** For server actions and route handlers: throws AuthzError. */
export async function requireUser(...roles: Role[]): Promise<CurrentUser> {
  return assertRole(await getCurrentUser(), roles);
}

/** For server actions and route handlers: alumni whose verification an admin approved. */
export async function requireApprovedAlumni(): Promise<CurrentUser> {
  const user = await requireUser("ALUMNI");
  if (!(await isApprovedAlumni(user.id))) {
    throw new AuthzError("FORBIDDEN", "Your alumni account is not verified yet.");
  }
  return user;
}

/**
 * For pages: redirects instead of throwing. Users without a role are sent to
 * onboarding first. Server actions re-check permissions themselves.
 */
export async function guardPage(...roles: Role[]): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!user.role) redirect("/onboarding/role");
  if (roles.length > 0 && !roles.includes(user.role)) redirect("/forbidden");
  return user;
}
