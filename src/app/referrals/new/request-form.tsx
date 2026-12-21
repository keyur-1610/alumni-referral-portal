"use client";

import Link from "next/link";
import { useActionState } from "react";
import { TextAreaField, TextField } from "@/components/form-field";
import { FormMessage } from "@/components/form-message";
import { SubmitButton } from "@/components/submit-button";
import { Button } from "@/components/ui/button";
import { initialFormState } from "@/lib/form-state";
import { MAX_MESSAGE_LENGTH } from "@/lib/validation/referral";
import { createReferralAction } from "../actions";

export function RequestForm({ alumniId, company }: { alumniId: string; company: string }) {
  const [state, action] = useActionState(createReferralAction, initialFormState);
  const values = state.values ?? {};
  const errors = state.fieldErrors ?? {};

  return (
    <form action={action} className="space-y-5" noValidate>
      <FormMessage state={state} />
      <input type="hidden" name="alumniId" value={alumniId} />
      <TextField
        name="roleTitle"
        label={`Role at ${company}`}
        placeholder="e.g. Software Engineer Intern"
        required
        maxLength={100}
        defaultValue={values.roleTitle}
        error={errors.roleTitle}
      />
      <TextField
        name="jobUrl"
        label="Link to the job posting (optional)"
        type="url"
        inputMode="url"
        placeholder="https://careers.example.com/jobs/123"
        maxLength={500}
        defaultValue={values.jobUrl}
        error={errors.jobUrl}
        hint="Alumni usually need the job ID or link to submit a referral."
      />
      <TextAreaField
        name="message"
        label="Message"
        required
        rows={6}
        minLength={30}
        maxLength={MAX_MESSAGE_LENGTH}
        defaultValue={values.message}
        error={errors.message}
        hint={`Say why you fit the role. 30 to ${MAX_MESSAGE_LENGTH} characters.`}
      />
      <div className="flex flex-wrap gap-2">
        <SubmitButton pendingText="Sending…">Send request</SubmitButton>
        <Button asChild variant="ghost">
          <Link href="/alumni">Cancel</Link>
        </Button>
      </div>
    </form>
  );
}
