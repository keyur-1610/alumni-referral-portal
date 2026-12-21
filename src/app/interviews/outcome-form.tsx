"use client";

import { useActionState } from "react";
import { FieldError, FormMessage } from "@/components/form-message";
import { SubmitButton } from "@/components/submit-button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { initialFormState } from "@/lib/form-state";
import { MAX_FEEDBACK_LENGTH, MIN_FEEDBACK_LENGTH, RATINGS } from "@/lib/validation/interview";
import { interviewOutcomeAction } from "./actions";

const SCALE = [1, 2, 3, 4, 5] as const;

/**
 * For the alumnus, once an interview has started: send feedback (marks it completed) or
 * mark a no-show. Stays mounted afterwards so the confirmation message is still shown.
 */
export function OutcomeForm({
  interviewId,
  student,
  open,
}: {
  interviewId: string;
  student: string;
  open: boolean;
}) {
  const [state, action] = useActionState(interviewOutcomeAction, initialFormState);
  const values = state.values ?? {};
  const errors = state.fieldErrors ?? {};
  const notesId = `feedbackNotes-${interviewId}`;

  if (!open) return <FormMessage state={state} />;

  return (
    <form action={action} className="space-y-4" noValidate>
      <FormMessage state={state} />
      <input type="hidden" name="interviewId" value={interviewId} />
      {RATINGS.map((rating) => {
        const errorId = `${rating.name}-${interviewId}-error`;
        return (
          <fieldset
            key={rating.name}
            className="space-y-2"
            aria-describedby={errors[rating.name] ? errorId : undefined}
          >
            <legend className="text-sm font-medium">
              {rating.label} <span className="text-muted-foreground font-normal">(1 to 5)</span>
            </legend>
            <div className="flex flex-wrap gap-2">
              {SCALE.map((score) => (
                <label
                  key={score}
                  className="has-[:checked]:bg-primary has-[:checked]:text-primary-foreground has-[:focus-visible]:ring-ring/50 relative flex min-h-10 min-w-10 cursor-pointer items-center justify-center rounded-lg border px-3 text-sm has-[:focus-visible]:ring-3"
                >
                  <input
                    type="radio"
                    name={rating.name}
                    value={score}
                    defaultChecked={values[rating.name] === String(score)}
                    className="absolute inset-0 cursor-pointer opacity-0"
                  />
                  {score}
                  <span className="sr-only"> out of 5</span>
                </label>
              ))}
            </div>
            <FieldError id={errorId} message={errors[rating.name]} />
          </fieldset>
        );
      })}
      <div className="space-y-2">
        <Label htmlFor={notesId}>Feedback for {student}</Label>
        <Textarea
          id={notesId}
          name="feedbackNotes"
          rows={5}
          minLength={MIN_FEEDBACK_LENGTH}
          maxLength={MAX_FEEDBACK_LENGTH}
          defaultValue={values.feedbackNotes}
          placeholder="What went well, and what to practise next."
          aria-invalid={errors.feedbackNotes ? true : undefined}
          aria-describedby={errors.feedbackNotes ? `${notesId}-error` : undefined}
        />
        <FieldError id={`${notesId}-error`} message={errors.feedbackNotes} />
      </div>
      <div className="flex flex-wrap gap-2">
        <SubmitButton name="outcome" value="COMPLETED" pendingText="Saving…">
          Send feedback
        </SubmitButton>
        <SubmitButton name="outcome" value="NO_SHOW" variant="outline" pendingText="Saving…">
          Mark as no-show
        </SubmitButton>
      </div>
    </form>
  );
}
