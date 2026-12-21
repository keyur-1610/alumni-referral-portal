"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { type FormState, formValues } from "@/lib/form-state";
import { toFormState } from "@/server/action";
import { getCurrentUser } from "@/server/authz";
import {
  bookInterview,
  cancelInterview,
  createSlot,
  deleteSlot,
  markInterviewNoShow,
  submitInterviewFeedback,
} from "@/server/interview";

function refresh() {
  revalidatePath("/interviews");
  revalidatePath("/interviews/slots");
  revalidatePath("/dashboard");
}

export async function createSlotAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  const values = formValues(formData);
  const state = await toFormState(() => createSlot(user, values), "Time added.");
  if (state.status !== "success") return { ...state, values };
  refresh();
  // Keep the length and link for the next slot; clear the time.
  return { ...state, values: { ...values, startsAt: "" } };
}

export async function deleteSlotAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  const state = await toFormState(() => deleteSlot(user, formData.get("slotId")), "Time removed.");
  if (state.status === "success") refresh();
  return state;
}

export async function bookInterviewAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await getCurrentUser();
  const values = formValues(formData);
  const state = await toFormState(() => bookInterview(user, values));
  if (state.status !== "success") return { ...state, values };
  refresh();
  redirect("/interviews?booked=1");
}

export async function cancelInterviewAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await getCurrentUser();
  const state = await toFormState(
    () => cancelInterview(user, formValues(formData)),
    "Interview cancelled. We emailed the other person.",
  );
  if (state.status === "success") refresh();
  return state;
}

export async function interviewOutcomeAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await getCurrentUser();
  const values = formValues(formData);
  const state =
    formData.get("outcome") === "NO_SHOW"
      ? await toFormState(
          () => markInterviewNoShow(user, formData.get("interviewId")),
          "Marked as no-show.",
        )
      : await toFormState(
          () => submitInterviewFeedback(user, values),
          "Feedback sent. The student has been told.",
        );
  if (state.status === "success") refresh();
  return state.status === "error" ? { ...state, values } : state;
}
