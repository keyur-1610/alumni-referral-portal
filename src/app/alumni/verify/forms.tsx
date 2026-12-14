"use client";

import { useActionState } from "react";
import { FieldError, FormMessage } from "@/components/form-message";
import { SubmitButton } from "@/components/submit-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { COLLEGE_EMAIL_EXAMPLE } from "@/config/college";
import { initialFormState } from "@/lib/form-state";
import { confirmCollegeCodeAction, sendCollegeCodeAction } from "./actions";

export function CollegeEmailForm({
  defaultEmail,
  resend = false,
}: {
  defaultEmail?: string;
  resend?: boolean;
}) {
  const [state, action] = useActionState(sendCollegeCodeAction, initialFormState);
  const error = state.fieldErrors?.collegeEmail;
  return (
    <form action={action} className="space-y-3" noValidate>
      <FormMessage state={state} />
      <div className="space-y-2">
        <Label htmlFor="collegeEmail">College email</Label>
        <Input
          id="collegeEmail"
          name="collegeEmail"
          type="email"
          autoComplete="off"
          required
          defaultValue={defaultEmail}
          placeholder={COLLEGE_EMAIL_EXAMPLE}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "collegeEmail-error collegeEmail-hint" : "collegeEmail-hint"}
        />
        <p id="collegeEmail-hint" className="text-muted-foreground text-sm">
          Your 13-digit enrollment number followed by @paruluniversity.ac.in
        </p>
        <FieldError id="collegeEmail-error" message={error} />
      </div>
      <SubmitButton variant={resend ? "outline" : "default"} pendingText="Sending…">
        {resend ? "Send a new code" : "Send code"}
      </SubmitButton>
    </form>
  );
}

export function CollegeCodeForm() {
  const [state, action] = useActionState(confirmCollegeCodeAction, initialFormState);
  const error = state.fieldErrors?.code;
  return (
    <form action={action} className="space-y-3" noValidate>
      <FormMessage state={state.fieldErrors?.code ? { status: "idle" } : state} />
      <div className="space-y-2">
        <Label htmlFor="code">6-digit code</Label>
        <Input
          id="code"
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]{6}"
          maxLength={6}
          required
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "code-error" : undefined}
          className="max-w-48 text-center text-lg tracking-[0.5em]"
        />
        <FieldError id="code-error" message={error} />
      </div>
      <SubmitButton pendingText="Checking…">Confirm code</SubmitButton>
    </form>
  );
}
