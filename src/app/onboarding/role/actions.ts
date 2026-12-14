"use server";

import { redirect } from "next/navigation";
import type { FormState } from "@/lib/form-state";
import { toFormState } from "@/server/action";
import { getCurrentUser } from "@/server/authz";
import { chooseRole } from "@/server/onboarding";

export async function chooseRoleAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  const state = await toFormState(() => chooseRole(user, formData.get("role")));
  if (state.status === "success") {
    redirect(formData.get("role") === "ALUMNI" ? "/alumni/verify" : "/dashboard");
  }
  return state;
}
