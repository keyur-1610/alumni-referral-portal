"use client";

import { useActionState, useState } from "react";
import { FormMessage } from "@/components/form-message";
import { SubmitButton } from "@/components/submit-button";
import { Button } from "@/components/ui/button";
import { initialFormState } from "@/lib/form-state";
import { withdrawReferralAction } from "./actions";

/** Stays mounted after the request closes so the confirmation message is still shown. */
export function WithdrawForm({
  requestId,
  label,
  open,
}: {
  requestId: string;
  label: string;
  open: boolean;
}) {
  const [state, action] = useActionState(withdrawReferralAction, initialFormState);
  const [confirming, setConfirming] = useState(false);

  return (
    <div className="space-y-2">
      <FormMessage state={state} />
      {!open ? null : confirming ? (
        <form action={action} className="flex flex-wrap items-center gap-2">
          <input type="hidden" name="requestId" value={requestId} />
          <span className="text-sm">Withdraw this request?</span>
          <SubmitButton variant="destructive" size="sm" pendingText="Withdrawing…">
            Yes, withdraw
          </SubmitButton>
          <Button type="button" variant="ghost" size="sm" onClick={() => setConfirming(false)}>
            Keep it
          </Button>
        </form>
      ) : (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setConfirming(true)}
          aria-label={`Withdraw ${label}`}
        >
          Withdraw
        </Button>
      )}
    </div>
  );
}
