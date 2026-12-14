"use client";

import { useActionState } from "react";
import { FormMessage } from "@/components/form-message";
import { SubmitButton } from "@/components/submit-button";
import { initialFormState } from "@/lib/form-state";
import { chooseRoleAction } from "./actions";

const OPTIONS = [
  {
    value: "STUDENT",
    title: "I am a student",
    description: "Find alumni, book mock interviews and request referrals.",
  },
  {
    value: "ALUMNI",
    title: "I am an alumnus / alumna",
    description:
      "Mentor students and refer them. Needs college email verification and admin approval.",
  },
] as const;

export function RoleForm({ canBeStudent }: { canBeStudent: boolean }) {
  const [state, action] = useActionState(chooseRoleAction, initialFormState);
  return (
    <form action={action} className="space-y-4">
      <FormMessage state={state} />
      <fieldset className="space-y-3">
        <legend className="mb-2 font-medium">Which describes you?</legend>
        {OPTIONS.map((option) => {
          const disabled = option.value === "STUDENT" && !canBeStudent;
          const hintId = `role-${option.value}-hint`;
          return (
            <label
              key={option.value}
              className="has-checked:border-primary has-checked:bg-muted has-focus-visible:ring-ring/50 flex cursor-pointer gap-3 rounded-lg border p-4 has-focus-visible:ring-3 has-disabled:cursor-not-allowed has-disabled:opacity-60"
            >
              <input
                type="radio"
                name="role"
                value={option.value}
                required
                disabled={disabled}
                aria-describedby={hintId}
                className="mt-1 size-4"
              />
              <span>
                <span className="block font-medium">{option.title}</span>
                <span id={hintId} className="text-muted-foreground block text-sm">
                  {disabled
                    ? "You signed in with a personal email. Students must sign in with their college email."
                    : option.description}
                </span>
              </span>
            </label>
          );
        })}
      </fieldset>
      <p className="text-muted-foreground text-sm">You cannot change this later.</p>
      <SubmitButton pendingText="Saving…">Continue</SubmitButton>
    </form>
  );
}
