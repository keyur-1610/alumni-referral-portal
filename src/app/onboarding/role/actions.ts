"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FormState } from "@/lib/form-state";
import { toFormState } from "@/server/action";
import { getCurrentUser } from "@/server/authz";
import { chooseRole } from "@/server/onboarding";

export async function chooseRoleAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  const state = await toFormState(() => chooseRole(user, formData.get("role")));
  if (state.status === "success") {
    // The header (in the root layout) shows links for the new role.
    revalidatePath("/", "layout");
    redirect(formData.get("role") === "ALUMNI" ? "/alumni/verify" : "/profile");
  }
  return state;
}
