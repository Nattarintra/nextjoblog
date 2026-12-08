import { APPLICATION_EVENTS, logApplicationEvent } from "@/lib/applications/log";
import { createStatusTransitionWriter } from "@/lib/applications/repository";
import { moveApplicationStatus } from "@/lib/applications/status-transition";
import { requireSession } from "@/lib/auth/require-session";
import type { StatusTransitionFormState, StatusTransitionInput } from "@/lib/applications/types";
import { isUuid } from "@/lib/applications/uuid";

function readFormData(formData: FormData): StatusTransitionInput {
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

export interface MoveApplicationStatusActionDependencies {
  requireSession: typeof requireSession;
  createWriter: () => ReturnType<typeof createStatusTransitionWriter> | Promise<ReturnType<typeof createStatusTransitionWriter>>;
  log: typeof logApplicationEvent;
  revalidate: (path: string) => void;
}

/** Creates a testable Server Action without exporting non-action helpers from the actions module. */
export function createMoveApplicationStatusAction(dependencies: MoveApplicationStatusActionDependencies) {
  return async function moveApplicationStatusAction(
    _previousState: StatusTransitionFormState,
    formData: FormData,
  ): Promise<StatusTransitionFormState> {
    const values = readFormData(formData);
    const session = await dependencies.requireSession();
    if (session.status === "verification_failed") return { status: "error", values };

    const userId = session.claims.sub;
    if (!userId) {
      dependencies.log(APPLICATION_EVENTS.statusTransitionMissingUserId);
      return { status: "error", values };
    }
    if (!isUuid(values.applicationId)) {
      dependencies.log(APPLICATION_EVENTS.statusTransitionNotFound);
      return { status: "error", values };
    }

    return moveApplicationStatus(
      {
        writer: await dependencies.createWriter(),
        log: dependencies.log,
        revalidate: dependencies.revalidate,
      },
      { ...values, userId },
    );
  };
}
