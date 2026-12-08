import { unstable_rethrow } from "next/navigation";

import { readApplicationFormData } from "@/lib/applications/form-data";
import type {
  ApplicationFormState,
  ApplicationFormValues,
  StatusTransitionFormState,
  StatusTransitionInput,
} from "@/lib/applications/types";
import { validateApplicationInput } from "@/lib/applications/validation";

export type ApplicationSubmit = (
  previousState: ApplicationFormState,
  formData: FormData,
) => Promise<ApplicationFormState>;

export type StatusTransitionSubmit = (
  previousState: StatusTransitionFormState,
  formData: FormData,
) => Promise<StatusTransitionFormState>;

function readStatusTransitionInput(formData: FormData): StatusTransitionInput {
  const read = (field: string) => {
    const value = formData.get(field);
    return typeof value === "string" ? value : "";
  };
  return {
    applicationId: read("application_id"),
    expectedStatus: read("expected_status"),
    targetStatus: read("status"),
  };
}

/** Keeps board cards in their source column when a Server Action request drops. */
export function withStatusTransitionFailureRecovery(submit: StatusTransitionSubmit): StatusTransitionSubmit {
  return async (previousState, formData) => {
    try {
      return await submit(previousState, formData);
    } catch (error) {
      unstable_rethrow(error);
      return { status: "error", values: readStatusTransitionInput(formData) };
    }
  };
}

/** Validates in the browser with the server's own rules; only valid input reaches `submit`. */
export function withClientValidation(submit: ApplicationSubmit): ApplicationSubmit {
  return async (previousState, formData) => {
    const { values } = readApplicationFormData(formData);
    const errors = validateApplicationInput(values);
    if (Object.keys(errors).length > 0) return { status: "invalid", errors, values };
    return submitKeepingInput(submit, previousState, formData, values);
  };
}

/**
 * A dropped connection rejects the action call itself (the server never got to return a state),
 * so it is mapped to the same "save failed" state: the form keeps the input and offers Retry.
 * Next's own control-flow errors (the redirect after a successful save) are rethrown untouched.
 */
async function submitKeepingInput(
  submit: ApplicationSubmit,
  previousState: ApplicationFormState,
  formData: FormData,
  values: ApplicationFormValues,
): Promise<ApplicationFormState> {
  try {
    return await submit(previousState, formData);
  } catch (error) {
    // A successful save ends in redirect(), which rejects the call on purpose: let the router have it.
    unstable_rethrow(error);
    return { status: "error", values };
  }
}
