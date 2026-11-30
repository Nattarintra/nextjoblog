"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

import { APPLICATION_EVENTS, logApplicationEvent } from "@/lib/applications/log";
import { logApplication } from "@/lib/applications/log-application";
import { readApplicationFormData } from "@/lib/applications/form-data";
import { applicationDetailPath } from "@/lib/applications/paths";
import { createApplicationContactWriter, createApplicationWriter } from "@/lib/applications/repository";
import { saveRecruiterContact } from "@/lib/applications/save-recruiter-contact";
import type {
  ApplicationFormState,
  RecruiterContactFormState,
  RecruiterContactInput,
} from "@/lib/applications/types";
import { validateRecruiterContact } from "@/lib/applications/validation";
import { requireSession } from "@/lib/auth/require-session";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function logApplicationAction(
  _previousState: ApplicationFormState,
  formData: FormData,
): Promise<ApplicationFormState> {
  const { values, clientId } = readApplicationFormData(formData);

  // An expired session redirects (and propagates); a failed check keeps the user's input.
  const session = await requireSession();
  if (session.status === "verification_failed") return { status: "error", values };

  const userId = session.claims.sub;
  if (!userId) {
    logApplicationEvent(APPLICATION_EVENTS.missingUserId);
    return { status: "error", values };
  }

  const result = await logApplication(
    {
      writer: createApplicationWriter(await createServerSupabaseClient()),
      newId: () => crypto.randomUUID(),
      log: logApplicationEvent,
    },
    { userId, clientId, values },
  );

  // redirect() throws, so it stays outside any try/catch.
  if (result.status === "created") redirect(applicationDetailPath(result.id));
  return result;
}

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

export function createSaveRecruiterContactAction(
  dependencies: SaveRecruiterContactActionDependencies,
) {
  return async function saveRecruiterContactAction(
    _previousState: RecruiterContactFormState,
    formData: FormData,
  ): Promise<RecruiterContactFormState> {
    const applicationId = formData.get("application_id");
    const values = readRecruiterContactFormData(formData);
    const session = await dependencies.requireSession();

    if (session.status === "verification_failed") {
      return { status: "error", values };
    }

    const userId = session.claims.sub;
    if (!userId) {
      dependencies.log(APPLICATION_EVENTS.recruiterMissingUserId);
      return { status: "error", values };
    }
    if (typeof applicationId !== "string" || applicationId === "") {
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

export const saveRecruiterContactAction = createSaveRecruiterContactAction({
  requireSession,
  createWriter: async () => createApplicationContactWriter(await createServerSupabaseClient()),
  log: logApplicationEvent,
  revalidate: revalidatePath,
});
