import type { ErrorLogDetails } from "@/lib/logging/error-details";

export const APPLICATION_EVENTS = {
  saveFailed: "applications.log.save_failed",
  idConflict: "applications.log.id_conflict_after_retry",
  missingUserId: "applications.log.missing_user_id",
  listFailed: "applications.log.list_failed",
  detailFailed: "applications.log.detail_failed",
  recruiterSaveFailed: "applications.recruiter.save_failed",
  recruiterMissingUserId: "applications.recruiter.missing_user_id",
  recruiterNotFound: "applications.recruiter.not_found",
  conversationNoteSaveFailed: "applications.conversation_note.save_failed",
  conversationNoteMissingUserId: "applications.conversation_note.missing_user_id",
  conversationNoteNotFound: "applications.conversation_note.not_found",
  statusTransitionSaveFailed: "applications.status_transition.save_failed",
  statusTransitionMissingUserId: "applications.status_transition.missing_user_id",
  statusTransitionNotFound: "applications.status_transition.not_found",
} as const;

export type ApplicationLogger = (event: string, details?: ErrorLogDetails) => void;

// Safe diagnostic fields only ({code}/{status}); never the raw error, user input or message.
export const logApplicationEvent: ApplicationLogger = (event, details) => {
  console.error(event, details ?? {});
};
