"use server";

import { revalidatePath } from "next/cache";
import { type FormState, formValues } from "@/lib/form-state";
import { toFormState } from "@/server/action";
import { getCurrentUser } from "@/server/authz";
import { saveAlumniProfile, saveStudentProfile } from "@/server/profile";
import { deleteResume, uploadResume } from "@/server/resume";

export async function saveProfileAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  const values = formValues(formData);
  const save = user?.role === "ALUMNI" ? saveAlumniProfile : saveStudentProfile;
  const state = await toFormState(() => save(user, values), "Profile saved.");
  if (state.status === "success") {
    revalidatePath("/profile");
    revalidatePath("/dashboard");
    revalidatePath("/alumni");
  }
  return { ...state, values };
}

/** One action for the resume card, so it shows a single, current message. */
export async function resumeAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  const state =
    formData.get("intent") === "delete"
      ? await toFormState(() => deleteResume(user), "Resume deleted.")
      : await toFormState(() => uploadResume(user, formData.get("resume")), "Resume uploaded.");
  if (state.status === "success") {
    revalidatePath("/profile");
    revalidatePath("/dashboard");
  }
  return state;
}
