"use client";

import { useActionState } from "react";
import type { ReferralStatus } from "@/generated/prisma/enums";
import { FieldError, FormMessage } from "@/components/form-message";
import { SubmitButton } from "@/components/submit-button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { initialFormState } from "@/lib/form-state";
import { MAX_RESPONSE_NOTE_LENGTH } from "@/lib/validation/referral";
import { respondToReferralAction } from "../actions";

/**
 * Accept or decline a pending request, or mark an accepted one as referred. Stays
 * mounted after the request closes so the confirmation message is still shown.
 */
export function RespondForm({
  requestId,
  status,
  student,
}: {
  requestId: string;
  status: ReferralStatus;
  student: string;
}) {
  const [state, action] = useActionState(respondToReferralAction, initialFormState);
  const noteId = `note-${requestId}`;
  const noteError = state.fieldErrors?.note;

  if (status !== "PENDING" && status !== "ACCEPTED") return <FormMessage state={state} />;

  return (
    <form action={action} className="space-y-3" noValidate>
      <FormMessage state={state} />
      <input type="hidden" name="requestId" value={requestId} />
      <div className="space-y-2">
        <Label htmlFor={noteId}>Note to {student} (optional)</Label>
        <Textarea
          id={noteId}
          name="note"
          rows={3}
          maxLength={MAX_RESPONSE_NOTE_LENGTH}
          placeholder={
            status === "PENDING"
              ? "e.g. Happy to help. Send me the job ID."
              : "e.g. Submitted. You should hear from the recruiter soon."
          }
          aria-invalid={noteError ? true : undefined}
          aria-describedby={noteError ? `${noteId}-error` : undefined}
        />
        <FieldError id={`${noteId}-error`} message={noteError} />
      </div>
      <div className="flex flex-wrap gap-2">
        {status === "PENDING" ? (
          <>
            <SubmitButton name="action" value="ACCEPT" pendingText="Saving…">
              Accept
            </SubmitButton>
            <SubmitButton name="action" value="DECLINE" variant="outline" pendingText="Saving…">
              Decline
            </SubmitButton>
          </>
        ) : (
          <SubmitButton name="action" value="MARK_REFERRED" pendingText="Saving…">
            Mark as referred
          </SubmitButton>
        )}
      </div>
    </form>
  );
}
