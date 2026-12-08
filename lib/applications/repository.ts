import type { SupabaseClient } from "@supabase/supabase-js";

import { MAX_APPLICATION_LIST_ROWS } from "@/lib/applications/limits";
import type {
  ApplicationDetailReader,
  ApplicationContactWriter,
  ApplicationReader,
  ApplicationWriter,
  ApplicationVisibilityReader,
  ConversationNoteReader,
  ConversationNoteWriter,
  StatusHistoryReader,
  StatusTransitionWriter,
} from "@/lib/applications/ports";
import type { ProfileTimeZoneReader } from "@/lib/applications/time-zone";
import { isUuid } from "@/lib/applications/uuid";
import {
  FIELD_NAMES,
  OPTIONAL_FIELD_NAMES,
  type ApplicationDetail,
  type ApplicationSummary,
  type InsertOutcome,
  type NewApplicationRecord,
  type ConversationNote,
  type StatusHistoryEntry,
} from "@/lib/applications/types";

const APPLICATIONS_TABLE = "applications";
const PROFILES_TABLE = "profiles";
const UNIQUE_VIOLATION_CODE = "23505";

const CONTENT_COLUMNS = FIELD_NAMES.join(", ");
const LIST_COLUMNS = ["id", CONTENT_COLUMNS, "status"].join(", ");
const IDEMPOTENCY_COLUMNS = [...FIELD_NAMES, ...OPTIONAL_FIELD_NAMES] as const;
const DETAIL_COLUMNS = ["id", ...IDEMPOTENCY_COLUMNS, "recruiter_name", "recruiter_contact", "status"].join(", ");
const RECRUITER_COLUMNS = "recruiter_name, recruiter_contact";
const CONVERSATION_NOTE_COLUMNS = "id, application_id, user_id, note, noted_at";
const STATUS_HISTORY_COLUMNS = "id, status, changed_at, transition_order";

/** Carries only the provider error code, so messages can never leak to callers or logs. */
export class ApplicationRepositoryError extends Error {
  constructor(readonly code?: string) {
    super("Application repository operation failed");
    this.name = "ApplicationRepositoryError";
  }
}

type StoredContent = Pick<ApplicationDetail, (typeof IDEMPOTENCY_COLUMNS)[number]>;

/** Explicit allow-list of insertable columns (mass-assignment guard). */
function toInsertRow(record: NewApplicationRecord) {
  return {
    id: record.id,
    user_id: record.user_id,
    title: record.title,
    company: record.company,
    applied_date: record.applied_date,
    location: record.location,
    posting_url: record.posting_url,
    status: record.status,
    closing_date: record.closing_date,
    salary_info: record.salary_info,
    work_format: record.work_format,
    contract_type: record.contract_type,
    discipline: record.discipline,
    tech_stack: record.tech_stack,
  };
}

function hasSameContent(stored: StoredContent, record: NewApplicationRecord): boolean {
  return IDEMPOTENCY_COLUMNS.every((field) => sameValue(stored[field], record[field]));
}

function sameValue(left: unknown, right: unknown): boolean {
  if (Array.isArray(left) || Array.isArray(right)) {
    return Array.isArray(left)
      && Array.isArray(right)
      && left.length === right.length
      && left.every((value, index) => value === right[index]);
  }
  return left === right;
}

async function classifyExistingRow(
  client: SupabaseClient,
  record: NewApplicationRecord,
): Promise<InsertOutcome> {
  const { data, error } = await client
    .from(APPLICATIONS_TABLE)
    .select(IDEMPOTENCY_COLUMNS.join(", "))
    .eq("id", record.id)
    .eq("user_id", record.user_id)
    .maybeSingle<StoredContent>();
  if (error) throw new ApplicationRepositoryError(error.code);
  return data && hasSameContent(data, record) ? "already_exists" : "id_conflict";
}

export function createApplicationWriter(client: SupabaseClient): ApplicationWriter {
  return {
    async insert(record) {
      const { error } = await client.from(APPLICATIONS_TABLE).insert(toInsertRow(record));
      if (!error) return "inserted";
      if (error.code !== UNIQUE_VIOLATION_CODE) throw new ApplicationRepositoryError(error.code);
      return classifyExistingRow(client, record);
    },
  };
}

export function createApplicationReader(client: SupabaseClient): ApplicationReader {
  return {
    async list() {
      const { data, error } = await client
        .from(APPLICATIONS_TABLE)
        .select(LIST_COLUMNS)
        .order("applied_date", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(MAX_APPLICATION_LIST_ROWS)
        .returns<ApplicationSummary[]>();
      if (error) throw new ApplicationRepositoryError(error.code);
      return data ?? [];
    },
  };
}

export function createApplicationDetailReader(client: SupabaseClient): ApplicationDetailReader {
  return {
    async get(id) {
      if (!isUuid(id)) return null;

      const { data, error } = await client
        .from(APPLICATIONS_TABLE)
        .select(DETAIL_COLUMNS)
        .eq("id", id)
        .maybeSingle<ApplicationDetail>();
      if (error) throw new ApplicationRepositoryError(error.code);
      return data ?? null;
    },
  };
}

function toConversationNote(row: {
  id: string;
  application_id: string;
  note: string;
  noted_at: string;
}): ConversationNote {
  return {
    id: row.id,
    applicationId: row.application_id,
    note: row.note,
    notedAt: row.noted_at,
  };
}

export function createConversationNoteReader(client: SupabaseClient): ConversationNoteReader {
  return {
    async list(applicationId) {
      const { data, error } = await client
        .from("conversation_notes")
        .select(CONVERSATION_NOTE_COLUMNS)
        .eq("application_id", applicationId)
        .order("noted_at", { ascending: false })
        .order("id", { ascending: false })
        .returns<Array<{ id: string; application_id: string; note: string; noted_at: string }>>();
      if (error) throw new ApplicationRepositoryError(error.code);
      return (data ?? []).map(toConversationNote);
    },
  };
}

export function createApplicationVisibilityReader(client: SupabaseClient): ApplicationVisibilityReader {
  return {
    async isVisible(applicationId) {
      const { data, error } = await client
        .from(APPLICATIONS_TABLE)
        .select("id")
        .eq("id", applicationId)
        .maybeSingle<{ id: string }>();
      if (error) throw new ApplicationRepositoryError(error.code);
      return Boolean(data);
    },
  };
}

export function createConversationNoteWriter(client: SupabaseClient): ConversationNoteWriter {
  return {
    async insert(input) {
      const { data, error } = await client
        .from("conversation_notes")
        .insert({
          application_id: input.applicationId,
          user_id: input.userId,
          note: input.note,
          noted_at: input.notedAt,
        })
        .select(CONVERSATION_NOTE_COLUMNS)
        .maybeSingle<{ id: string; application_id: string; note: string; noted_at: string }>();
      if (error || !data) throw new ApplicationRepositoryError(error?.code);
      return toConversationNote(data);
    },
  };
}

export function createApplicationContactWriter(client: SupabaseClient): ApplicationContactWriter {
  return {
    async updateRecruiterContact(applicationId, contact) {
      const { data, error } = await client
        .from(APPLICATIONS_TABLE)
        .update({
          recruiter_name: contact.recruiterName,
          recruiter_contact: contact.recruiterContact,
        })
        .eq("id", applicationId)
        .select(RECRUITER_COLUMNS)
        .maybeSingle<{ recruiter_name: string | null; recruiter_contact: string | null }>();
      if (error) throw new ApplicationRepositoryError(error.code);
      if (!data) return null;
      return {
        recruiterName: data.recruiter_name,
        recruiterContact: data.recruiter_contact,
      };
    },
  };
}

export function createStatusTransitionWriter(client: SupabaseClient): StatusTransitionWriter {
  return {
    async updateStatus(applicationId, expectedStatus, targetStatus) {
      const { data, error } = await client
        .from(APPLICATIONS_TABLE)
        .update({ status: targetStatus })
        .eq("id", applicationId)
        .eq("status", expectedStatus)
        .select("status")
        .maybeSingle<{ status: StatusHistoryEntry["status"] }>();
      if (error) throw new ApplicationRepositoryError(error.code);
      return data ?? null;
    },
  };
}

export function createStatusHistoryReader(client: SupabaseClient): StatusHistoryReader {
  return {
    async list(applicationId) {
      const { data, error } = await client
        .from("status_history")
        .select(STATUS_HISTORY_COLUMNS)
        .eq("application_id", applicationId)
        .order("transition_order", { ascending: true })
        .returns<Array<{
          id: string;
          status: StatusHistoryEntry["status"];
          changed_at: string;
          transition_order: number;
        }>>();
      if (error) throw new ApplicationRepositoryError(error.code);
      return (data ?? []).map((row) => ({
        id: row.id,
        status: row.status,
        changedAt: row.changed_at,
        transitionOrder: row.transition_order,
      }));
    },
  };
}

export function createProfileTimeZoneReader(
  client: SupabaseClient,
  userId: string,
): ProfileTimeZoneReader {
  return {
    async getTimeZone() {
      const { data, error } = await client
        .from(PROFILES_TABLE)
        .select("timezone")
        .eq("id", userId)
        .maybeSingle<{ timezone: string }>();
      if (error) throw new ApplicationRepositoryError(error.code);
      return data?.timezone ?? null;
    },
  };
}
