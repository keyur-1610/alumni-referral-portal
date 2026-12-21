"use client";

import { useActionState } from "react";
import { FormMessage } from "@/components/form-message";
import { SubmitButton } from "@/components/submit-button";
import { initialFormState } from "@/lib/form-state";
import { deleteSlotAction } from "../actions";

export function DeleteSlotForm({ slotId, label }: { slotId: string; label: string }) {
  const [state, action] = useActionState(deleteSlotAction, initialFormState);
  return (
    <form action={action} className="space-y-2">
      <FormMessage state={state} />
      <input type="hidden" name="slotId" value={slotId} />
      <SubmitButton variant="outline" size="sm" pendingText="Removing…">
        Remove<span className="sr-only"> {label}</span>
      </SubmitButton>
    </form>
  );
}
