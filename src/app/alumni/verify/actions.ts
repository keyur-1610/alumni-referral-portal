"use server";

import { revalidatePath } from "next/cache";
import type { FormState } from "@/lib/form-state";
import { toFormState } from "@/server/action";
import { getCurrentUser } from "@/server/authz";
import { confirmCollegeCode, startCollegeVerification } from "@/server/verification";

export async function sendCollegeCodeAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await getCurrentUser();
  const state = await toFormState(
    () => startCollegeVerification(user, formData.get("collegeEmail")),
    "Code sent. Check your college inbox.",
  );
  if (state.status === "success") revalidatePath("/alumni/verify");
  return state;
}

export async function confirmCollegeCodeAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await getCurrentUser();
  const state = await toFormState(() => confirmCollegeCode(user, formData.get("code")));
  if (state.status === "success") {
    revalidatePath("/alumni/verify");
    revalidatePath("/dashboard");
  }
  return state;
}
