import { APPLICATION_EVENTS, type ApplicationLogger } from "@/lib/applications/log";
import { applicationDetailPath } from "@/lib/applications/paths";
import type { ApplicationContactWriter } from "@/lib/applications/ports";
import type {
  RecruiterContactFormState,
  RecruiterContactInput,
} from "@/lib/applications/types";
import { validateRecruiterContact } from "@/lib/applications/validation";
import { describeError } from "@/lib/logging/error-details";

export interface SaveRecruiterContactDependencies {
  writer: ApplicationContactWriter;
  log: ApplicationLogger;
  revalidate: (path: string) => void;
}

export interface SaveRecruiterContactInput {
  applicationId: string;
  userId: string;
  values: RecruiterContactInput;
}

/** Validates and persists one contact using the session-bound writer/RLS boundary. */
export async function saveRecruiterContact(
  dependencies: SaveRecruiterContactDependencies,
  input: SaveRecruiterContactInput,
): Promise<RecruiterContactFormState> {
  if (!input.userId) {
    dependencies.log(APPLICATION_EVENTS.recruiterMissingUserId);
    return { status: "error", values: input.values };
  }

  const validation = validateRecruiterContact(input.values);
  if (Object.keys(validation.errors).length > 0) {
    return { status: "invalid", errors: validation.errors, values: input.values };
  }

  try {
    const contact = await dependencies.writer.updateRecruiterContact(
      input.applicationId,
      validation.contact,
    );
    if (!contact) {
      dependencies.log(APPLICATION_EVENTS.recruiterNotFound);
      return { status: "error", values: input.values };
    }

    dependencies.revalidate(applicationDetailPath(input.applicationId));
    return { status: "success", contact };
  } catch (error) {
    dependencies.log(APPLICATION_EVENTS.recruiterSaveFailed, describeError(error));
    return { status: "error", values: input.values };
  }
}
