"use client";

import { useActionState } from "react";
import { FieldError, FormMessage } from "@/components/form-message";
import { SubmitButton } from "@/components/submit-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { initialFormState } from "@/lib/form-state";
import { requestLoginCode } from "./actions";

export function LoginForm() {
  const [state, action] = useActionState(requestLoginCode, initialFormState);
  const emailError = state.fieldErrors?.email;
  return (
    <form action={action} className="space-y-4" noValidate>
      <FormMessage state={state} />
      <div className="space-y-2">
        <Label htmlFor="email">Email address</Label>
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          autoFocus
          aria-invalid={emailError ? true : undefined}
          aria-describedby={emailError ? "email-error email-hint" : "email-hint"}
        />
        <p id="email-hint" className="text-muted-foreground text-sm">
          Students: use your college email (enrollment number@paruluniversity.ac.in).
        </p>
        <FieldError id="email-error" message={emailError} />
      </div>
      <SubmitButton className="w-full" pendingText="Sending code…">
        Send me a code
      </SubmitButton>
    </form>
  );
}
