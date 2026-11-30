import { APPLICATION_EVENTS, logApplicationEvent } from "@/lib/applications/log";
import { createApplicationContactWriter } from "@/lib/applications/repository";
import { saveRecruiterContact } from "@/lib/applications/save-recruiter-contact";
import { requireSession } from "@/lib/auth/require-session";
import type { RecruiterContactFormState, RecruiterContactInput } from "@/lib/applications/types";
import { isUuid } from "@/lib/applications/uuid";
import { validateRecruiterContact } from "@/lib/applications/validation";

function readRecruiterContactFormData(formData: FormData): RecruiterContactInput {
  const read = (field: keyof RecruiterContactInput) => {
    const value = formData.get(field);
    return typeof value === "string" ? value : "";
  };
  return {
    recruiter_name: read("recruiter_name"),
    recruiter_contact: read("recruiter_contact"),
  };
}

export interface SaveRecruiterContactActionDependencies {
  requireSession: typeof requireSession;
  createWriter: () => ReturnType<typeof createApplicationContactWriter> | Promise<ReturnType<typeof createApplicationContactWriter>>;
  log: typeof logApplicationEvent;
  revalidate: (path: string) => void;
}

/** Creates a testable action handler without placing a non-action export in a Server Actions module. */
export function createSaveRecruiterContactAction(dependencies: SaveRecruiterContactActionDependencies) {
  return async function saveRecruiterContactAction(
    _previousState: RecruiterContactFormState,
    formData: FormData,
  ): Promise<RecruiterContactFormState> {
    const applicationId = formData.get("application_id");
    const values = readRecruiterContactFormData(formData);
    const session = await dependencies.requireSession();

    if (session.status === "verification_failed") return { status: "error", values };

    const userId = session.claims.sub;
    if (!userId) {
      dependencies.log(APPLICATION_EVENTS.recruiterMissingUserId);
      return { status: "error", values };
    }
    if (typeof applicationId !== "string" || !isUuid(applicationId)) {
      dependencies.log(APPLICATION_EVENTS.recruiterNotFound);
      return { status: "error", values };
    }
    const validation = validateRecruiterContact(values);
    if (Object.keys(validation.errors).length > 0) {
      return { status: "invalid", errors: validation.errors, values };
    }

    return saveRecruiterContact(
      {
        writer: await dependencies.createWriter(),
        log: dependencies.log,
        revalidate: dependencies.revalidate,
      },
      { applicationId, userId, values },
    );
  };
}
