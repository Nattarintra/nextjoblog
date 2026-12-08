export const APPLICATION_STATUSES = [
  "interested",
  "preparing",
  "applied",
  "recruiter_contacted",
  "interview_scheduled",
  "technical_test",
  "reference_check",
  "offer_received",
  "rejected",
  "withdrawn",
] as const;

export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export type StatusHistoryEntry = {
  id: string;
  status: ApplicationStatus;
  changedAt: string;
  transitionOrder: number;
};

export type StatusTransitionInput = {
  applicationId: string;
  expectedStatus: string;
  targetStatus: string;
};

export type StatusTransitionFieldErrors = Partial<
  Record<"application_id" | "expected_status" | "status", string>
>;

export type StatusTransitionFormState =
  | undefined
  | { status: "invalid"; errors: StatusTransitionFieldErrors; values: StatusTransitionInput }
  | { status: "error"; values: StatusTransitionInput }
  | { status: "success" };

/** Column names of the five required fields, in form order. */
export const FIELD_NAMES = ["title", "company", "applied_date", "location", "posting_url"] as const;

export const OPTIONAL_FIELD_NAMES = [
  "closing_date",
  "salary_info",
  "work_format",
  "contract_type",
  "discipline",
  "tech_stack",
] as const;

export const ALL_FIELD_NAMES = [...FIELD_NAMES, ...OPTIONAL_FIELD_NAMES] as const;

export type RequiredFieldName = (typeof FIELD_NAMES)[number];
export type OptionalFieldName = (typeof OPTIONAL_FIELD_NAMES)[number];
export type FieldName = (typeof ALL_FIELD_NAMES)[number];

export type RequiredFormValues = Record<RequiredFieldName, string>;

export type JobDetailsValues = {
  closing_date: string;
  salary_info: string;
  work_format: string;
  contract_type: string;
  discipline: string;
  tech_stack: string[];
};

export type ApplicationFormValues = RequiredFormValues & JobDetailsValues;

export const RECRUITER_FIELD_NAMES = ["recruiter_name", "recruiter_contact"] as const;
export type RecruiterFieldName = (typeof RECRUITER_FIELD_NAMES)[number];
export type RecruiterContactInput = Record<RecruiterFieldName, string>;
export type RecruiterContactFieldErrors = Partial<Record<RecruiterFieldName, string>>;

/** Domain value for the single optional recruiter contact on an application. */
export type RecruiterContact = {
  recruiterName: string | null;
  recruiterContact: string | null;
};

export type RecruiterContactFormState =
  | undefined
  | { status: "invalid"; errors: RecruiterContactFieldErrors; values: RecruiterContactInput }
  | { status: "error"; values: RecruiterContactInput }
  | { status: "success"; contact: RecruiterContact };

export type ConversationNote = {
  id: string;
  applicationId: string;
  note: string;
  notedAt: string;
};

export type ConversationNoteInput = {
  note: string;
  noted_at_date: string;
};

export type ConversationNoteFieldName = keyof ConversationNoteInput;
export type ConversationNoteFieldErrors = Partial<
  Record<ConversationNoteFieldName, string>
>;

export type ConversationNoteFormState =
  | undefined
  | { status: "invalid"; errors: ConversationNoteFieldErrors; values: ConversationNoteInput }
  | { status: "error"; values: ConversationNoteInput }
  | { status: "success"; today: string };

type StoredRecruiterContact = {
  recruiter_name: string | null;
  recruiter_contact: string | null;
};

export type NullableJobDetails = {
  closing_date: string | null;
  salary_info: string | null;
  work_format: string | null;
  contract_type: string | null;
  discipline: string | null;
  tech_stack: string[];
};

export type FieldErrors = Partial<Record<FieldName, string>>;

type ApplicationRecordBase = RequiredFormValues & NullableJobDetails & {
  id: string;
  user_id: string;
  status: ApplicationStatus;
};

export type NewApplicationRecord = ApplicationRecordBase;

/** What the list screen needs per row; never the full record. */
export type ApplicationSummary = Pick<NewApplicationRecord, "id" | "status"> & RequiredFormValues;

export type ApplicationDetail = ApplicationRecordBase & StoredRecruiterContact;

/** Outcome of a single insert attempt. `id_conflict` = id taken by different content or by another user. */
export type InsertOutcome = "inserted" | "already_exists" | "id_conflict";

export type LogApplicationResult =
  | { status: "created"; id: string }
  | { status: "invalid"; errors: FieldErrors; values: ApplicationFormValues }
  | { status: "error"; values: ApplicationFormValues };

/** State a form receives back from the action; success redirects, so it never appears here. */
export type ApplicationFormState = undefined | Exclude<LogApplicationResult, { status: "created" }>;
