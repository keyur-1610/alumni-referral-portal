"use client";

import { useActionState } from "react";
import { TextField } from "@/components/form-field";
import { FieldError, FormMessage } from "@/components/form-message";
import { SubmitButton } from "@/components/submit-button";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { initialFormState } from "@/lib/form-state";
import { INTERVIEW_DURATIONS } from "@/lib/validation/interview";
import { createSlotAction } from "../actions";

export function SlotForm({
  min,
  max,
  defaultMeetingUrl,
}: {
  /** datetime-local bounds, in IST. */
  min: string;
  max: string;
  defaultMeetingUrl: string;
}) {
  const [state, action] = useActionState(createSlotAction, initialFormState);
  const values = state.values ?? {};
  const errors = state.fieldErrors ?? {};

  return (
    <form action={action} className="space-y-5" noValidate>
      <FormMessage state={state} />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          name="startsAt"
          label="Start (IST)"
          type="datetime-local"
          step={300}
          min={min}
          max={max}
          required
          defaultValue={values.startsAt}
          error={errors.startsAt}
        />
        <div className="space-y-2">
          <Label htmlFor="durationMin">Length</Label>
          <NativeSelect
            id="durationMin"
            name="durationMin"
            defaultValue={values.durationMin ?? "45"}
            aria-invalid={errors.durationMin ? true : undefined}
            aria-describedby={errors.durationMin ? "durationMin-error" : undefined}
          >
            {INTERVIEW_DURATIONS.map((minutes) => (
              <option key={minutes} value={minutes}>
                {minutes} minutes
              </option>
            ))}
          </NativeSelect>
          <FieldError id="durationMin-error" message={errors.durationMin} />
        </div>
      </div>
      <TextField
        name="meetingUrl"
        label="Meeting link"
        type="url"
        inputMode="url"
        placeholder="https://meet.google.com/abc-defg-hij"
        maxLength={500}
        required
        defaultValue={values.meetingUrl ?? defaultMeetingUrl}
        error={errors.meetingUrl}
        hint="Google Meet, Zoom, Teams or any other video call. The student gets it once they book."
      />
      <SubmitButton pendingText="Adding…">Add time</SubmitButton>
    </form>
  );
}
