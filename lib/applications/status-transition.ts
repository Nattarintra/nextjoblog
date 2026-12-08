import { APPLICATION_EVENTS, type ApplicationLogger } from "@/lib/applications/log";
import { applicationDetailPath, APPLICATIONS_PATH } from "@/lib/applications/paths";
import type { StatusTransitionWriter } from "@/lib/applications/ports";
import type { ApplicationStatus, StatusTransitionFormState, StatusTransitionInput } from "@/lib/applications/types";
import { describeError } from "@/lib/logging/error-details";
import { validateStatusTransition } from "@/lib/applications/validation";

export interface StatusTransitionDependencies {
  writer: StatusTransitionWriter;
  log: ApplicationLogger;
  revalidate: (path: string) => void;
}

export interface StatusTransitionServiceInput extends StatusTransitionInput {
  userId: string;
}

/** Validates and conditionally persists one status transition behind the session-bound writer. */
export async function moveApplicationStatus(
  dependencies: StatusTransitionDependencies,
  input: StatusTransitionServiceInput,
): Promise<StatusTransitionFormState> {
  const values: StatusTransitionInput = {
    applicationId: input.applicationId,
    expectedStatus: input.expectedStatus,
    targetStatus: input.targetStatus,
  };

  if (!input.userId) {
    dependencies.log(APPLICATION_EVENTS.statusTransitionMissingUserId);
    return { status: "error", values };
  }

  const validation = validateStatusTransition(values);
  if (Object.keys(validation.errors).length > 0) {
    return { status: "invalid", errors: validation.errors, values };
  }

  try {
    const result = await dependencies.writer.updateStatus(
      input.applicationId,
      input.expectedStatus as ApplicationStatus,
      input.targetStatus as ApplicationStatus,
    );
    if (!result) {
      dependencies.log(APPLICATION_EVENTS.statusTransitionNotFound);
      return { status: "error", values };
    }

    dependencies.revalidate(APPLICATIONS_PATH);
    dependencies.revalidate(applicationDetailPath(input.applicationId));
    return { status: "success" };
  } catch (error) {
    dependencies.log(APPLICATION_EVENTS.statusTransitionSaveFailed, describeError(error));
    return { status: "error", values };
  }
}
