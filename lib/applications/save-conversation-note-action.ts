import { APPLICATION_EVENTS, logApplicationEvent } from "@/lib/applications/log";
import { createApplicationVisibilityReader, createConversationNoteWriter } from "@/lib/applications/repository";
import { saveConversationNote } from "@/lib/applications/save-conversation-note";
import { requireSession } from "@/lib/auth/require-session";
import type { ConversationNoteFormState, ConversationNoteInput } from "@/lib/applications/types";
import { isUuid } from "@/lib/applications/uuid";

function readConversationNoteFormData(formData: FormData): ConversationNoteInput {
  const read = (field: keyof ConversationNoteInput) => {
    const value = formData.get(field);
    return typeof value === "string" ? value : "";
  };
  return { note: read("note"), noted_at_date: read("noted_at_date") };
}

export interface SaveConversationNoteActionDependencies {
  requireSession: typeof requireSession;
  createVisibilityReader: () => ReturnType<typeof createApplicationVisibilityReader> | Promise<ReturnType<typeof createApplicationVisibilityReader>>;
  createWriter: () => ReturnType<typeof createConversationNoteWriter> | Promise<ReturnType<typeof createConversationNoteWriter>>;
  getTimeZone: (userId: string) => Promise<string>;
  now: () => Date;
  log: typeof logApplicationEvent;
  revalidate: (path: string) => void;
}

/** Creates a testable Server Action without exporting non-action helpers from the actions module. */
export function createSaveConversationNoteAction(dependencies: SaveConversationNoteActionDependencies) {
  return async function saveConversationNoteAction(
    _previousState: ConversationNoteFormState,
    formData: FormData,
  ): Promise<ConversationNoteFormState> {
    const applicationId = formData.get("application_id");
    const values = readConversationNoteFormData(formData);
    const session = await dependencies.requireSession();

    if (session.status === "verification_failed") return { status: "error", values };

    const userId = session.claims.sub;
    if (!userId) {
      dependencies.log(APPLICATION_EVENTS.conversationNoteMissingUserId);
      return { status: "error", values };
    }
    if (typeof applicationId !== "string" || !isUuid(applicationId)) {
      dependencies.log(APPLICATION_EVENTS.conversationNoteNotFound);
      return { status: "error", values };
    }

    return saveConversationNote(
      {
        visibilityReader: await dependencies.createVisibilityReader(),
        createWriter: dependencies.createWriter,
        getTimeZone: () => dependencies.getTimeZone(userId),
        now: dependencies.now,
        log: dependencies.log,
        revalidate: dependencies.revalidate,
      },
      { applicationId, userId, values },
    );
  };
}
