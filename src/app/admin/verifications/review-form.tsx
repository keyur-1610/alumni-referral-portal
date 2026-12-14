"use client";

import { useActionState, useState } from "react";
import { FieldError, FormMessage } from "@/components/form-message";
import { SubmitButton } from "@/components/submit-button";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { initialFormState } from "@/lib/form-state";
import { reviewVerificationAction } from "./actions";

export function ReviewForm({ requestId, applicant }: { requestId: string; applicant: string }) {
  const [state, action] = useActionState(reviewVerificationAction, initialFormState);
  const [rejecting, setRejecting] = useState(false);
  const noteId = `note-${requestId}`;
  const noteError = state.fieldErrors?.note;

  return (
    <div className="space-y-3">
      <FormMessage state={state} />
      {rejecting ? (
        <form action={action} noValidate className="space-y-2">
          <input type="hidden" name="requestId" value={requestId} />
          <input type="hidden" name="decision" value="REJECT" />
          <Label htmlFor={noteId}>Reason for rejecting {applicant}</Label>
          <Textarea
            id={noteId}
            name="note"
            required
            minLength={5}
            maxLength={500}
            autoFocus
            aria-invalid={noteError ? true : undefined}
            aria-describedby={noteError ? `${noteId}-error` : undefined}
          />
          <FieldError id={`${noteId}-error`} message={noteError} />
          <div className="flex gap-2">
            <SubmitButton variant="destructive" pendingText="Rejecting…">
              Confirm reject
            </SubmitButton>
            <Button type="button" variant="ghost" onClick={() => setRejecting(false)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <div className="flex gap-2">
          <form action={action}>
            <input type="hidden" name="requestId" value={requestId} />
            <input type="hidden" name="decision" value="APPROVE" />
            <SubmitButton pendingText="Approving…" aria-label={`Approve ${applicant}`}>
              Approve
            </SubmitButton>
          </form>
          <Button
            type="button"
            variant="outline"
            onClick={() => setRejecting(true)}
            aria-label={`Reject ${applicant}`}
          >
            Reject
          </Button>
        </div>
      )}
    </div>
  );
}
