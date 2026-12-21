import { db } from "@/lib/db";
import type { Role } from "@/generated/prisma/enums";
import type { CurrentUser } from "@/server/authz";

/** Empties every table. Call in beforeEach so tests never depend on each other. */
export async function resetDb(): Promise<void> {
  await db.$executeRawUnsafe(
    `TRUNCATE TABLE mock_interviews, interview_slots, referral_requests, resumes, student_profiles, alumni_profiles, verification_requests, sessions, verification_tokens, rate_limits, users RESTART IDENTITY CASCADE`,
  );
}

let counter = 0;

export async function createUser(
  overrides: { email?: string; role?: Role | null; deletedAt?: Date } = {},
): Promise<CurrentUser> {
  counter += 1;
  const user = await db.user.create({
    data: {
      email: overrides.email ?? `user${counter}@example.com`,
      role: overrides.role === undefined ? null : overrides.role,
      deletedAt: overrides.deletedAt,
    },
  });
  return { id: user.id, email: user.email, role: user.role };
}

export { db };
