"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/**
 * Plain GET form to Auth.js's callback, so it works without JavaScript. With JavaScript it
 * submits only once: a code works once, so a second submit (a double-click, or Enter then a
 * click) would use it up and drop the first response, and with it the session cookie.
 */
export function CodeForm({ action, email }: { action: string; email: string }) {
  const [submitting, setSubmitting] = useState(false);
  // The ref blocks a second submit at once, even before React re-renders.
  const submitted = useRef(false);

  // Coming back with the Back button restores the page as it was left: re-enable the form.
  useEffect(() => {
    const reset = (event: PageTransitionEvent) => {
      if (event.persisted) {
        submitted.current = false;
        setSubmitting(false);
      }
    };
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);

  return (
    <form
      action={action}
      method="get"
      className="space-y-4"
      onSubmit={(event) => {
        if (submitted.current) {
          event.preventDefault();
          return;
        }
        submitted.current = true;
        setSubmitting(true);
      }}
    >
      <input type="hidden" name="email" value={email} />
      <input type="hidden" name="callbackUrl" value="/dashboard" />
      <div className="space-y-2">
        <Label htmlFor="token">6-digit code</Label>
        <Input
          id="token"
          name="token"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]{6}"
          maxLength={6}
          required
          autoFocus
          readOnly={submitting}
          aria-describedby="token-hint"
          className="text-center text-lg tracking-[0.5em]"
        />
        <p id="token-hint" className="text-muted-foreground text-sm">
          Check your spam folder if you do not see it.
        </p>
      </div>
      <Button type="submit" className="w-full" aria-disabled={submitting}>
        {submitting ? "Signing in…" : "Sign in"}
      </Button>
    </form>
  );
}
