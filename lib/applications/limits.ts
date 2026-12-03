export const MAX_TEXT_LENGTH = 200;
export const MAX_RECRUITER_NAME_LENGTH = MAX_TEXT_LENGTH;
export const MAX_RECRUITER_CONTACT_LENGTH = MAX_TEXT_LENGTH;
export const RECRUITER_TOAST_DISMISS_MS = 4_000;
export const MAX_URL_LENGTH = 2048;
/** Explicit safety bound for the Story 1.4 application list. */
export const MAX_APPLICATION_LIST_ROWS = 500;
export const DEFAULT_TIME_ZONE = "Europe/Stockholm";
export const MAX_TAG_COUNT = 20;
export const MAX_TAG_LENGTH = 40;
export const TAG_LIMITS = { maxCount: MAX_TAG_COUNT, maxLength: MAX_TAG_LENGTH } as const;
/** Conversation notes are intentionally bounded to keep detail pages readable. */
export const MAX_CONVERSATION_NOTE_LENGTH = 2_000;
export const CONVERSATION_NOTE_BACKDATED_HOUR = 12;
