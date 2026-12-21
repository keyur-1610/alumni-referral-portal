"use client";

import { useActionState, useState } from "react";
import { FieldError, FormMessage } from "@/components/form-message";
import { SubmitButton } from "@/components/submit-button";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { initialFormState } from "@/lib/form-state";
import { MAX_CANCEL_REASON_LENGTH } from "@/lib/validation/interview";
import { cancelInterviewAction } from "./actions";

/** Stays mounted after the interview is cancelled so the confirmation message is still shown. */
export function CancelForm({
  interviewId,
  label,
  open,
}: {
  interviewId: string;
  label: string;
  open: boolean;
}) {
  const [state, action] = useActionState(cancelInterviewAction, initialFormState);
  const [confirming, setConfirming] = useState(false);
  const reasonId = `reason-${interviewId}`;
  const reasonError = state.fieldErrors?.reason;

  return (
    <div className="space-y-2">
      <FormMessage state={state} />
      {!open ? null : confirming ? (
        <form action={action} className="space-y-3" noValidate>
          <input type="hidden" name="interviewId" value={interviewId} />
          <div className="space-y-2">
            <Label htmlFor={reasonId}>Reason (optional)</Label>
            <Textarea
              id={reasonId}
              name="reason"
              rows={2}
              maxLength={MAX_CANCEL_REASON_LENGTH}
              placeholder="e.g. Something came up at work. Sorry!"
              aria-invalid={reasonError ? true : undefined}
              aria-describedby={reasonError ? `${reasonId}-error` : undefined}
            />
            <FieldError id={`${reasonId}-error`} message={reasonError} />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <SubmitButton variant="destructive" size="sm" pendingText="Cancelling…">
              Yes, cancel interview
            </SubmitButton>
            <Button type="button" variant="ghost" size="sm" onClick={() => setConfirming(false)}>
              Keep it
            </Button>
          </div>
        </form>
      ) : (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setConfirming(true)}
          aria-label={`Cancel ${label}`}
        >
          Cancel
        </Button>
      )}
    </div>
  );
}
