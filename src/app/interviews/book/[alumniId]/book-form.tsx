"use client";

import Link from "next/link";
import { useActionState } from "react";
import { TextAreaField } from "@/components/form-field";
import { FieldError, FormMessage } from "@/components/form-message";
import { SubmitButton } from "@/components/submit-button";
import { Button } from "@/components/ui/button";
import { initialFormState } from "@/lib/form-state";
import { INTERVIEW_TYPES, MAX_FOCUS_NOTE_LENGTH } from "@/lib/validation/interview";
import { bookInterviewAction } from "../../actions";

const radioCard =
  "has-[:checked]:border-primary has-[:checked]:bg-primary/5 has-[:focus-visible]:ring-ring/50 flex cursor-pointer items-center gap-3 rounded-lg border p-3 text-sm has-[:focus-visible]:ring-3";

export function BookForm({
  slots,
}: {
  /** Already formatted on the server, so the times read the same everywhere. */
  slots: { id: string; label: string }[];
}) {
  const [state, action] = useActionState(bookInterviewAction, initialFormState);
  const values = state.values ?? {};
  const errors = state.fieldErrors ?? {};

  return (
    <form action={action} className="space-y-5" noValidate>
      <FormMessage state={state} />
      <fieldset className="space-y-2" aria-describedby={errors.slotId ? "slotId-error" : undefined}>
        <legend className="mb-2 text-sm font-medium">Time (IST)</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {slots.map((slot) => (
            <label key={slot.id} className={radioCard}>
              <input
                type="radio"
                name="slotId"
                value={slot.id}
                defaultChecked={values.slotId === slot.id}
                className="size-4"
              />
              {slot.label}
            </label>
          ))}
        </div>
        <FieldError id="slotId-error" message={errors.slotId} />
      </fieldset>
      <fieldset className="space-y-2" aria-describedby={errors.type ? "type-error" : undefined}>
        <legend className="mb-2 text-sm font-medium">Type of interview</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {Object.entries(INTERVIEW_TYPES).map(([value, label]) => (
            <label key={value} className={radioCard}>
              <input
                type="radio"
                name="type"
                value={value}
                defaultChecked={(values.type ?? "TECHNICAL") === value}
                className="size-4"
              />
              {label}
            </label>
          ))}
        </div>
        <FieldError id="type-error" message={errors.type} />
      </fieldset>
      <TextAreaField
        name="focusNote"
        label="What do you want to practise? (optional)"
        rows={4}
        maxLength={MAX_FOCUS_NOTE_LENGTH}
        placeholder="e.g. DSA rounds for SDE internships: arrays, graphs and explaining my approach."
        defaultValue={values.focusNote}
        error={errors.focusNote}
      />
      <div className="flex flex-wrap gap-2">
        <SubmitButton pendingText="Booking…">Book interview</SubmitButton>
        <Button asChild variant="ghost">
          <Link href="/alumni">Cancel</Link>
        </Button>
      </div>
    </form>
  );
}
