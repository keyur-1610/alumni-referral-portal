"use client";

import { useActionState } from "react";
import { SelectField, TextAreaField, TextField } from "@/components/form-field";
import { FormMessage } from "@/components/form-message";
import { SubmitButton } from "@/components/submit-button";
import { BRANCHES } from "@/config/college";
import { initialFormState } from "@/lib/form-state";
import { MAX_SKILLS } from "@/lib/validation/profile";
import { saveProfileAction } from "./actions";

/** Saved values as form strings (skills joined with commas). */
export type ProfileFormValues = Record<string, string>;

export function ProfileForm({
  role,
  saved,
}: {
  role: "STUDENT" | "ALUMNI";
  saved: ProfileFormValues;
}) {
  const [state, action] = useActionState(saveProfileAction, initialFormState);
  // After a failed save, show what the user typed rather than the saved values.
  const values = state.status === "error" && state.values ? state.values : saved;
  const errors = state.fieldErrors ?? {};
  const isAlumni = role === "ALUMNI";
  const yearNow = new Date().getFullYear();

  return (
    <form action={action} className="space-y-5" noValidate>
      <FormMessage state={state} />
      <TextField
        name="name"
        label="Full name"
        autoComplete="name"
        required
        defaultValue={values.name}
        error={errors.name}
      />
      <div className="grid gap-5 sm:grid-cols-2">
        <SelectField
          name="branch"
          label="Branch"
          placeholder="Choose your branch"
          options={BRANCHES}
          required
          defaultValue={values.branch ?? ""}
          error={errors.branch}
        />
        <TextField
          name="gradYear"
          label={isAlumni ? "Graduation year" : "Expected graduation year"}
          inputMode="numeric"
          pattern="[0-9]{4}"
          maxLength={4}
          placeholder={String(isAlumni ? yearNow - 2 : yearNow + 1)}
          required
          defaultValue={values.gradYear}
          error={errors.gradYear}
        />
      </div>
      {isAlumni ? (
        <>
          <div className="grid gap-5 sm:grid-cols-2">
            <TextField
              name="company"
              label="Current company"
              autoComplete="organization"
              required
              defaultValue={values.company}
              error={errors.company}
            />
            <TextField
              name="jobTitle"
              label="Job title"
              autoComplete="organization-title"
              required
              defaultValue={values.jobTitle}
              error={errors.jobTitle}
            />
          </div>
          <TextField
            name="location"
            label="Location (optional)"
            placeholder="e.g. Bengaluru"
            defaultValue={values.location}
            error={errors.location}
          />
        </>
      ) : null}
      <TextField
        name="skills"
        label="Skills (optional)"
        hint={`Separate with commas, up to ${MAX_SKILLS}. e.g. React, SQL, Java`}
        defaultValue={values.skills}
        error={errors.skills}
      />
      <TextAreaField
        name="bio"
        label="About you (optional)"
        maxLength={500}
        rows={4}
        hint="Up to 500 characters."
        defaultValue={values.bio}
        error={errors.bio}
      />
      <div className="grid gap-5 sm:grid-cols-2">
        <TextField
          name="linkedinUrl"
          label="LinkedIn (optional)"
          type="url"
          inputMode="url"
          placeholder="https://www.linkedin.com/in/…"
          defaultValue={values.linkedinUrl}
          error={errors.linkedinUrl}
        />
        {isAlumni ? null : (
          <TextField
            name="githubUrl"
            label="GitHub (optional)"
            type="url"
            inputMode="url"
            placeholder="https://github.com/…"
            defaultValue={values.githubUrl}
            error={errors.githubUrl}
          />
        )}
      </div>
      {isAlumni ? (
        <>
          <label className="flex cursor-pointer items-start gap-3 rounded-lg border p-4">
            <input
              type="checkbox"
              name="openToReferrals"
              defaultChecked={values.openToReferrals === "on"}
              aria-describedby="openToReferrals-hint"
              className="mt-1 size-4"
            />
            <span>
              <span className="block font-medium">Open to referrals</span>
              <span id="openToReferrals-hint" className="text-muted-foreground block text-sm">
                Students can see that you are willing to refer them at{" "}
                {values.company || "your company"}.
              </span>
            </span>
          </label>
          <label className="flex cursor-pointer items-start gap-3 rounded-lg border p-4">
            <input
              type="checkbox"
              name="openToInterviews"
              defaultChecked={values.openToInterviews === "on"}
              aria-describedby="openToInterviews-hint"
              className="mt-1 size-4"
            />
            <span>
              <span className="block font-medium">Open to mock interviews</span>
              <span id="openToInterviews-hint" className="text-muted-foreground block text-sm">
                Students can book the interview times you add on the Interviews page.
              </span>
            </span>
          </label>
        </>
      ) : null}
      <SubmitButton pendingText="Saving…">Save profile</SubmitButton>
    </form>
  );
}
