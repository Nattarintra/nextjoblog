"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

import { APPLICATION_EVENTS, logApplicationEvent } from "@/lib/applications/log";
import { logApplication } from "@/lib/applications/log-application";
import { readApplicationFormData } from "@/lib/applications/form-data";
import { applicationDetailPath } from "@/lib/applications/paths";
import { createApplicationContactWriter, createApplicationWriter } from "@/lib/applications/repository";
import { createSaveRecruiterContactAction } from "@/lib/applications/save-recruiter-contact-action";
import type {
  ApplicationFormState,
  RecruiterContactFormState,
} from "@/lib/applications/types";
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

export async function saveRecruiterContactAction(
  previousState: RecruiterContactFormState,
  formData: FormData,
): Promise<RecruiterContactFormState> {
  return createSaveRecruiterContactAction({
    requireSession,
    createWriter: async () => createApplicationContactWriter(await createServerSupabaseClient()),
    log: logApplicationEvent,
    revalidate: revalidatePath,
  })(previousState, formData);
}
