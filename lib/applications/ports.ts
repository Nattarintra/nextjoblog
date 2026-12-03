import type {
  ApplicationDetail,
  ApplicationSummary,
  ConversationNote,
  InsertOutcome,
  NewApplicationRecord,
  RecruiterContact,
} from "@/lib/applications/types";

/** Write side of persistence (ISP: callers that only save never see `list`). */
export interface ApplicationWriter {
  insert(record: NewApplicationRecord): Promise<InsertOutcome>;
}

/** Focused mutation capability for recruiter fields (ISP). */
export interface ApplicationContactWriter {
  updateRecruiterContact(applicationId: string, contact: RecruiterContact): Promise<RecruiterContact | null>;
}

/** Read side of persistence, scoped to the signed-in user by the implementation. */
export interface ApplicationReader {
  list(): Promise<ApplicationSummary[]>;
}

/** Detail read side, scoped to the signed-in user by the implementation. */
export interface ApplicationDetailReader {
  get(id: string): Promise<ApplicationDetail | null>;
}

/** Read notes without widening the application detail projection. */
export interface ConversationNoteReader {
  list(applicationId: string): Promise<ConversationNote[]>;
}

/** Insert-only capability for the conversation-notes feature. */
export interface ConversationNoteWriter {
  insert(input: {
    applicationId: string;
    userId: string;
    note: string;
    notedAt: string;
  }): Promise<ConversationNote>;
}

/** Narrow ownership check used before a note is inserted. */
export interface ApplicationVisibilityReader {
  isVisible(applicationId: string): Promise<boolean>;
}
