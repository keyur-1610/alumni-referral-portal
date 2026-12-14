"use server";

import { revalidatePath } from "next/cache";
import type { FormState } from "@/lib/form-state";
import { toFormState } from "@/server/action";
import { getCurrentUser } from "@/server/authz";
import { reviewVerification } from "@/server/verification";

export async function reviewVerificationAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const admin = await getCurrentUser();
  const decision = formData.get("decision");
  const state = await toFormState(
    () =>
      reviewVerification(admin, {
        decision,
        requestId: formData.get("requestId"),
        ...(decision === "REJECT" && { note: formData.get("note") }),
      }),
    decision === "APPROVE" ? "Approved." : "Rejected.",
  );
  if (state.status === "success") {
    revalidatePath("/admin/verifications");
    revalidatePath("/dashboard");
  }
  return state;
}
