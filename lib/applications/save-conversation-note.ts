import { conversationNoteTimestamp, validateConversationNoteInput } from "@/lib/applications/conversation-notes";
import { APPLICATION_EVENTS, type ApplicationLogger } from "@/lib/applications/log";
import { applicationDetailPath } from "@/lib/applications/paths";
import type { ApplicationVisibilityReader, ConversationNoteWriter } from "@/lib/applications/ports";
import type { ConversationNoteFormState, ConversationNoteInput } from "@/lib/applications/types";
import { describeError } from "@/lib/logging/error-details";

export interface SaveConversationNoteDependencies {
  visibilityReader: ApplicationVisibilityReader;
  createWriter: () => ConversationNoteWriter | Promise<ConversationNoteWriter>;
  getTimeZone: () => Promise<string>;
  now: () => Date;
  log: ApplicationLogger;
  revalidate: (path: string) => void;
}

export interface SaveConversationNoteInput {
  applicationId: string;
  userId: string;
  values: ConversationNoteInput;
}

/** Validates and persists one note behind both application and database ownership checks. */
export async function saveConversationNote(
  dependencies: SaveConversationNoteDependencies,
  input: SaveConversationNoteInput,
): Promise<ConversationNoteFormState> {
  if (!input.userId) {
    dependencies.log(APPLICATION_EVENTS.conversationNoteMissingUserId);
    return { status: "error", values: input.values };
  }

  const currentInstant = dependencies.now();
  let timeZone: string;
  try {
    timeZone = await dependencies.getTimeZone();
  } catch (error) {
    dependencies.log(APPLICATION_EVENTS.conversationNoteSaveFailed, describeError(error));
    return { status: "error", values: input.values };
  }

  const validation = validateConversationNoteInput(input.values, { currentInstant, timeZone });
  if (Object.keys(validation.errors).length > 0) {
    return { status: "invalid", errors: validation.errors, values: input.values };
  }

  try {
    if (!(await dependencies.visibilityReader.isVisible(input.applicationId))) {
      dependencies.log(APPLICATION_EVENTS.conversationNoteNotFound);
      return { status: "error", values: input.values };
    }

    const writer = await dependencies.createWriter();
    await writer.insert({
      applicationId: input.applicationId,
      userId: input.userId,
      note: validation.values.note,
      notedAt: conversationNoteTimestamp(validation.values.noted_at_date, { currentInstant, timeZone }),
    });
    dependencies.revalidate(applicationDetailPath(input.applicationId));
    return { status: "success", today: validation.values.noted_at_date };
  } catch (error) {
    dependencies.log(APPLICATION_EVENTS.conversationNoteSaveFailed, describeError(error));
    return { status: "error", values: input.values };
  }
}
