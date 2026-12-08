"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

import { APPLICATION_EVENTS, logApplicationEvent } from "@/lib/applications/log";
import { logApplication } from "@/lib/applications/log-application";
import { readApplicationFormData } from "@/lib/applications/form-data";
import { applicationDetailPath } from "@/lib/applications/paths";
import {
  createApplicationContactWriter,
  createApplicationVisibilityReader,
  createApplicationWriter,
  createConversationNoteWriter,
  createProfileTimeZoneReader,
  createStatusTransitionWriter,
} from "@/lib/applications/repository";
import { createSaveConversationNoteAction } from "@/lib/applications/save-conversation-note-action";
import { createSaveRecruiterContactAction } from "@/lib/applications/save-recruiter-contact-action";
import type {
  ApplicationFormState,
  ConversationNoteFormState,
  RecruiterContactFormState,
} from "@/lib/applications/types";
import { requireSession } from "@/lib/auth/require-session";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getUserTimeZone } from "@/lib/applications/time-zone";
import { createMoveApplicationStatusAction } from "@/lib/applications/move-application-status-action";
import type { StatusTransitionFormState } from "@/lib/applications/types";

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

export async function saveConversationNoteAction(
  previousState: ConversationNoteFormState,
  formData: FormData,
): Promise<ConversationNoteFormState> {
  return createSaveConversationNoteAction({
    requireSession,
    createVisibilityReader: async () => createApplicationVisibilityReader(await createServerSupabaseClient()),
    createWriter: async () => createConversationNoteWriter(await createServerSupabaseClient()),
    getTimeZone: async (userId) => getUserTimeZone(createProfileTimeZoneReader(await createServerSupabaseClient(), userId)),
    now: () => new Date(),
    log: logApplicationEvent,
    revalidate: revalidatePath,
  })(previousState, formData);
}

export async function moveApplicationStatusAction(
  previousState: StatusTransitionFormState,
  formData: FormData,
): Promise<StatusTransitionFormState> {
  return createMoveApplicationStatusAction({
    requireSession,
    createWriter: async () => createStatusTransitionWriter(await createServerSupabaseClient()),
    log: logApplicationEvent,
    revalidate: revalidatePath,
  })(previousState, formData);
}
