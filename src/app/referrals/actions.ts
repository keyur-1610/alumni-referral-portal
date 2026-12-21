"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { type FormState, formValues } from "@/lib/form-state";
import { toFormState } from "@/server/action";
import { getCurrentUser } from "@/server/authz";
import {
  createReferralRequest,
  respondToReferralRequest,
  withdrawReferralRequest,
} from "@/server/referral";

function refresh() {
  revalidatePath("/referrals");
  revalidatePath("/referrals/inbox");
  revalidatePath("/dashboard");
}

export async function createReferralAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await getCurrentUser();
  const values = formValues(formData);
  const state = await toFormState(() => createReferralRequest(user, values));
  if (state.status !== "success") return { ...state, values };
  refresh();
  redirect("/referrals?sent=1");
}

export async function withdrawReferralAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await getCurrentUser();
  const state = await toFormState(
    () => withdrawReferralRequest(user, formData.get("requestId")),
    "Request withdrawn.",
  );
  if (state.status === "success") refresh();
  return state;
}

const RESPONSE_MESSAGES: Record<string, string> = {
  ACCEPT: "Request accepted. The student has been told.",
  DECLINE: "Request declined. The student has been told.",
  MARK_REFERRED: "Marked as referred. The student has been told.",
};

export async function respondToReferralAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await getCurrentUser();
  const action = String(formData.get("action") ?? "");
  const state = await toFormState(
    () =>
      respondToReferralRequest(user, {
        requestId: formData.get("requestId"),
        action,
        note: formData.get("note") ?? undefined,
      }),
    RESPONSE_MESSAGES[action],
  );
  if (state.status === "success") refresh();
  return state;
}
