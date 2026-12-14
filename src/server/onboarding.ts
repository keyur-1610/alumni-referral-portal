import { isCollegeEmail } from "@/config/college";
import { db, type DbClient } from "@/lib/db";
import { fail, ok, type Result } from "@/lib/result";
import { roleChoiceSchema } from "@/lib/validation/auth";
import { assertRole, type CurrentUser } from "@/server/authz";

/**
 * A user picks STUDENT or ALUMNI once, right after their first sign-in.
 * Students must have signed in with their college email.
 */
export async function chooseRole(
  actor: CurrentUser | null,
  rawRole: unknown,
  client: DbClient = db,
): Promise<Result<{ role: "STUDENT" | "ALUMNI" }>> {
  const user = assertRole(actor);
  const parsed = roleChoiceSchema.safeParse(rawRole);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Choose a role");
  const role = parsed.data;

  if (user.role) return fail("You have already chosen a role.");
  if (role === "STUDENT" && !isCollegeEmail(user.email)) {
    return fail(
      "Students must sign in with their college email (13-digit enrollment number @paruluniversity.ac.in). Sign out and sign in again with it.",
    );
  }

  // Conditional update: two parallel submissions cannot both set a role.
  const updated = await client.user.updateMany({
    where: { id: user.id, role: null, deletedAt: null },
    data: { role },
  });
  if (updated.count !== 1) return fail("You have already chosen a role.");
  return ok({ role });
}
