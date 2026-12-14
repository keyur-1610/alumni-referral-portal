import type { FormState } from "@/lib/form-state";
import type { Result } from "@/lib/result";
import { AuthzError } from "@/server/authz";

/** Runs a service call from a server action and turns the outcome into form state. */
export async function toFormState(
  run: () => Promise<Result<unknown>>,
  successMessage?: string,
): Promise<FormState> {
  try {
    const result = await run();
    if (result.ok) return { status: "success", message: successMessage };
    return { status: "error", message: result.error, fieldErrors: result.fieldErrors };
  } catch (error) {
    if (error instanceof AuthzError) return { status: "error", message: error.message };
    throw error;
  }
}
