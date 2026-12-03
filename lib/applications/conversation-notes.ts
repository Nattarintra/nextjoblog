import { localDateTimeToUtc, todayInTimeZone, isValidIsoDate } from "@/lib/applications/dates";
import { CONVERSATION_NOTE_BACKDATED_HOUR, MAX_CONVERSATION_NOTE_LENGTH } from "@/lib/applications/limits";
import { CONVERSATION_NOTE_MESSAGES } from "@/lib/applications/messages";
import { hasControlCharacters, normalizeText } from "@/lib/applications/text";
import type {
  ConversationNote,
  ConversationNoteFieldErrors,
  ConversationNoteInput,
} from "@/lib/applications/types";

export type ConversationNoteValidationContext = {
  currentInstant: Date;
  timeZone: string;
};

export type ConversationNoteValidationResult = {
  values: ConversationNoteInput;
  errors: ConversationNoteFieldErrors;
};

export function normalizeConversationNoteInput(input: ConversationNoteInput): ConversationNoteInput {
  return {
    note: normalizeText(input.note),
    noted_at_date: input.noted_at_date.trim(),
  };
}

export function validateConversationNoteInputShape(input: ConversationNoteInput): ConversationNoteValidationResult {
  const values = normalizeConversationNoteInput(input);
  const errors: ConversationNoteFieldErrors = {};

  if (!values.note) errors.note = CONVERSATION_NOTE_MESSAGES.required;
  else if (hasControlCharacters(values.note)) {
    errors.note = CONVERSATION_NOTE_MESSAGES.invalidCharacters;
  } else if (values.note.length > MAX_CONVERSATION_NOTE_LENGTH) {
    errors.note = CONVERSATION_NOTE_MESSAGES.tooLong(MAX_CONVERSATION_NOTE_LENGTH);
  }

  if (!isValidIsoDate(values.noted_at_date)) {
    errors.noted_at_date = CONVERSATION_NOTE_MESSAGES.invalidDate;
  }

  return { values, errors };
}

export function validateConversationNoteInput(
  input: ConversationNoteInput,
  context: ConversationNoteValidationContext,
): ConversationNoteValidationResult {
  const { values, errors } = validateConversationNoteInputShape(input);

  const today = todayInTimeZone(context.currentInstant, context.timeZone);
  if (!errors.noted_at_date && values.noted_at_date > today) {
    errors.noted_at_date = CONVERSATION_NOTE_MESSAGES.futureDate;
  }

  return { values, errors };
}

/** Use the exact captured instant for today; normalize earlier dates to local noon. */
export function conversationNoteTimestamp(
  notedAtDate: string,
  context: ConversationNoteValidationContext,
): string {
  const today = todayInTimeZone(context.currentInstant, context.timeZone);
  if (!isValidIsoDate(notedAtDate) || notedAtDate > today) {
    throw new RangeError("Conversation note date must be a valid current or earlier date");
  }
  return notedAtDate === today
    ? context.currentInstant.toISOString()
    : localDateTimeToUtc(notedAtDate, CONVERSATION_NOTE_BACKDATED_HOUR, context.timeZone).toISOString();
}

export function sortConversationNotes(notes: readonly ConversationNote[]): ConversationNote[] {
  return [...notes].sort((left, right) => {
    const timestampOrder = right.notedAt.localeCompare(left.notedAt);
    return timestampOrder || right.id.localeCompare(left.id);
  });
}

export function formatConversationNoteDateTime(isoTimestamp: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(isoTimestamp));
}
