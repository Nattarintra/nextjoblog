import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";

import {
  ApplicationRepositoryError,
  createApplicationDetailReader,
  createApplicationVisibilityReader,
  createApplicationContactWriter,
  createApplicationReader,
  createApplicationWriter,
  createStatusHistoryReader,
  createStatusTransitionWriter,
  createConversationNoteReader,
  createConversationNoteWriter,
  createProfileTimeZoneReader,
} from "@/lib/applications/repository";
import { MAX_APPLICATION_LIST_ROWS } from "@/lib/applications/limits";
import type { NewApplicationRecord } from "@/lib/applications/types";

type Result = { data?: unknown; error?: { code?: string } | null };

/** Chainable fake of the query builder: every call is recorded, awaiting resolves `result`. */
function fakeClient(results: { insert?: Result; select?: Result }) {
  const calls: Array<[string, unknown[]]> = [];
  const builder: Record<string, unknown> = {};
  const record = (name: string, result?: Result) =>
    vi.fn((...args: unknown[]) => {
      calls.push([name, args]);
      return result ? Promise.resolve({ data: null, error: null, ...result }) : builder;
    });
  builder.select = record("select");
  builder.update = record("update");
  builder.eq = record("eq");
  builder.order = vi.fn((...args: unknown[]) => {
    calls.push(["order", args]);
    return builder;
  });
  builder.limit = vi.fn((...args: unknown[]) => {
    calls.push(["limit", args]);
    return builder;
  });
  builder.returns = record("returns", results.select);
  builder.maybeSingle = record("maybeSingle", results.select);
  const insert = vi.fn((...args: unknown[]) => {
    calls.push(["insert", args]);
    const chain = { ...builder } as Record<string, unknown> & { then: Promise<unknown>["then"] };
    chain.select = vi.fn((...selectArgs: unknown[]) => {
      calls.push(["select", selectArgs]);
      return chain;
    });
    chain.maybeSingle = vi.fn(() => Promise.resolve({ data: null, error: null, ...results.select }));
    chain.then = ((resolve, reject) => Promise.resolve({ data: null, error: null, ...results.insert }).then(resolve, reject)) as Promise<unknown>["then"];
    return chain;
  });
  const from = vi.fn((table: string) => {
    calls.push(["from", [table]]);
    return { ...builder, insert };
  });
  return { client: { from } as unknown as SupabaseClient, calls, insert };
}

const RECORD: NewApplicationRecord = {
  id: "id-1",
  user_id: "user-1",
  title: "Dev",
  company: "Acme",
  applied_date: "2026-11-19",
  location: "Stockholm",
  posting_url: "https://acme.test/1",
  status: "applied",
  closing_date: null,
  salary_info: null,
  work_format: null,
  contract_type: null,
  discipline: null,
  tech_stack: [],
};

describe("createApplicationWriter", () => {
  it("inserts exactly the allow-listed keys and ignores spoofed extras", async () => {
    const { client, insert } = fakeClient({ insert: {} });
    const spoofed = { ...RECORD, status: "applied", created_at: "2000-01-01", role: "admin" } as NewApplicationRecord;
    expect(await createApplicationWriter(client).insert(spoofed)).toBe("inserted");
    const row = insert.mock.calls[0][0] as object;
    expect(Object.keys(row).sort()).toEqual(
      [
        "applied_date", "closing_date", "company", "contract_type", "discipline", "id", "location",
        "posting_url", "salary_info", "status", "tech_stack", "title", "user_id", "work_format",
      ],
    );
  });

  it("returns already_exists when the stored row has identical content", async () => {
    const stored = { title: "Dev", company: "Acme", applied_date: "2026-11-19", location: "Stockholm", posting_url: "https://acme.test/1", closing_date: null, salary_info: null, work_format: null, contract_type: null, discipline: null, tech_stack: [] };
    const { client, calls } = fakeClient({ insert: { error: { code: "23505" } }, select: { data: stored } });
    expect(await createApplicationWriter(client).insert(RECORD)).toBe("already_exists");
    expect(calls).toContainEqual(["eq", ["user_id", "user-1"]]);
  });

  it("returns id_conflict when the stored content differs", async () => {
    const stored = { title: "Other", company: "Acme", applied_date: "2026-11-19", location: "Stockholm", posting_url: "https://acme.test/1", closing_date: null, salary_info: null, work_format: null, contract_type: null, discipline: null, tech_stack: [] };
    const { client } = fakeClient({ insert: { error: { code: "23505" } }, select: { data: stored } });
    expect(await createApplicationWriter(client).insert(RECORD)).toBe("id_conflict");
  });

  it("returns id_conflict when the row is not visible to the user", async () => {
    const { client } = fakeClient({ insert: { error: { code: "23505" } }, select: { data: null } });
    expect(await createApplicationWriter(client).insert(RECORD)).toBe("id_conflict");
  });

  it("throws a code-only error for other insert failures", async () => {
    const { client } = fakeClient({ insert: { error: { code: "42501" } } });
    await expect(createApplicationWriter(client).insert(RECORD)).rejects.toMatchObject({ code: "42501" });
  });

  it("throws when the ownership re-select fails", async () => {
    const { client } = fakeClient({ insert: { error: { code: "23505" } }, select: { error: { code: "XX000" } } });
    await expect(createApplicationWriter(client).insert(RECORD)).rejects.toBeInstanceOf(ApplicationRepositoryError);
  });

  it("returns id_conflict when optional content differs", async () => {
    const stored = { title: "Dev", company: "Acme", applied_date: "2026-11-19", location: "Stockholm", posting_url: "https://acme.test/1", closing_date: null, salary_info: null, work_format: "remote", contract_type: null, discipline: null, tech_stack: [] };
    const { client } = fakeClient({ insert: { error: { code: "23505" } }, select: { data: stored } });
    expect(await createApplicationWriter(client).insert(RECORD)).toBe("id_conflict");
  });

  it("treats identical optional arrays as already_exists", async () => {
    const stored = { title: "Dev", company: "Acme", applied_date: "2026-11-19", location: "Stockholm", posting_url: "https://acme.test/1", closing_date: null, salary_info: null, work_format: null, contract_type: null, discipline: null, tech_stack: [] };
    const { client } = fakeClient({ insert: { error: { code: "23505" } }, select: { data: stored } });
    expect(await createApplicationWriter(client).insert(RECORD)).toBe("already_exists");
  });
});

describe("createApplicationReader", () => {
  it("lists newest first by applied date then creation time, selecting list columns only", async () => {
    const rows = [{ id: "a" }];
    const { client, calls } = fakeClient({ select: { data: rows } });
    expect(await createApplicationReader(client).list()).toEqual(rows);
    expect(calls).toContainEqual(["from", ["applications"]]);
    expect(calls.filter(([name]) => name === "order").map(([, args]) => args)).toEqual([
      ["applied_date", { ascending: false }],
      ["created_at", { ascending: false }],
    ]);
    const selected = calls.find(([name]) => name === "select")?.[1][0] as string;
    expect(selected).toBe("id, title, company, applied_date, location, posting_url, status");
  });

  it("caps the list at the page size", async () => {
    const { client, calls } = fakeClient({ select: { data: [] } });
    await createApplicationReader(client).list();
    expect(calls).toContainEqual(["limit", [MAX_APPLICATION_LIST_ROWS]]);
  });

  it("returns an empty list when no data comes back", async () => {
    const { client } = fakeClient({ select: { data: null } });
    expect(await createApplicationReader(client).list()).toEqual([]);
  });

  it("throws on a query error", async () => {
    const { client } = fakeClient({ select: { error: { code: "XX000" } } });
    await expect(createApplicationReader(client).list()).rejects.toMatchObject({ code: "XX000" });
  });
});

describe("createApplicationDetailReader", () => {
  const id = "11111111-1111-4111-8111-111111111111";

  it("reads a detail row by a valid UUID", async () => {
    const detail = { ...RECORD, id };
    const { client, calls } = fakeClient({ select: { data: detail } });
    expect(await createApplicationDetailReader(client).get(id)).toEqual(detail);
    expect(calls).toContainEqual(["eq", ["id", id]]);
    expect(calls.find(([name]) => name === "select")?.[1][0]).toBe(
      "id, title, company, applied_date, location, posting_url, closing_date, salary_info, work_format, contract_type, discipline, tech_stack, recruiter_name, recruiter_contact, status",
    );
  });

  it("returns null without querying for malformed or missing ids", async () => {
    const { client, calls } = fakeClient({ select: { data: null } });
    expect(await createApplicationDetailReader(client).get("not-a-uuid")).toBeNull();
    expect(calls).toEqual([]);
  });

  it("returns null when the row is not visible", async () => {
    const { client } = fakeClient({ select: { data: null } });
    expect(await createApplicationDetailReader(client).get(id)).toBeNull();
  });

  it("throws a code-only error when the detail query fails", async () => {
    const { client } = fakeClient({ select: { error: { code: "XX000" } } });
    await expect(createApplicationDetailReader(client).get(id)).rejects.toMatchObject({ code: "XX000" });
  });
});

describe("createApplicationContactWriter", () => {
  const contact = { recruiterName: "Anna Svensson", recruiterContact: "+46 70 123 45 67" };

  it("updates only the recruiter columns and returns the stored contact", async () => {
    const { client, calls } = fakeClient({ select: { data: { recruiter_name: contact.recruiterName, recruiter_contact: contact.recruiterContact } } });
    await expect(createApplicationContactWriter(client).updateRecruiterContact("app-1", contact)).resolves.toEqual(contact);
    expect(calls).toContainEqual(["update", [{ recruiter_name: "Anna Svensson", recruiter_contact: "+46 70 123 45 67" }]]);
    expect(calls).toContainEqual(["eq", ["id", "app-1"]]);
    expect(calls).toContainEqual(["select", ["recruiter_name, recruiter_contact"]]);
  });

  it("supports name-only and clear updates", async () => {
    const { client } = fakeClient({ select: { data: { recruiter_name: "Anna Svensson", recruiter_contact: null } } });
    await expect(createApplicationContactWriter(client).updateRecruiterContact("app-1", { recruiterName: "Anna Svensson", recruiterContact: null })).resolves.toEqual({ recruiterName: "Anna Svensson", recruiterContact: null });
    const clear = fakeClient({ select: { data: { recruiter_name: null, recruiter_contact: null } } });
    await expect(createApplicationContactWriter(clear.client).updateRecruiterContact("app-1", { recruiterName: null, recruiterContact: null })).resolves.toEqual({ recruiterName: null, recruiterContact: null });
  });

  it("returns null for an inaccessible row", async () => {
    const { client } = fakeClient({ select: { data: null } });
    await expect(createApplicationContactWriter(client).updateRecruiterContact("app-1", contact)).resolves.toBeNull();
  });

  it("maps provider failures to the safe repository error", async () => {
    const { client } = fakeClient({ select: { error: { code: "42501" } } });
    await expect(createApplicationContactWriter(client).updateRecruiterContact("app-1", contact)).rejects.toMatchObject({
      name: "ApplicationRepositoryError",
      code: "42501",
      message: "Application repository operation failed",
    });
  });
});

describe("status transition repositories", () => {
  const applicationId = "11111111-1111-4111-8111-111111111111";

  it("updates only an expected current status and returns the stored target", async () => {
    const { client, calls } = fakeClient({ select: { data: { status: "rejected" } } });
    await expect(createStatusTransitionWriter(client).updateStatus(applicationId, "applied", "rejected"))
      .resolves.toEqual({ status: "rejected" });
    expect(calls).toContainEqual(["update", [{ status: "rejected" }]]);
    expect(calls).toContainEqual(["eq", ["id", applicationId]]);
    expect(calls).toContainEqual(["eq", ["status", "applied"]]);
    expect(calls).toContainEqual(["select", ["status"]]);
  });

  it("returns null for inaccessible or stale rows", async () => {
    const { client } = fakeClient({ select: { data: null } });
    await expect(createStatusTransitionWriter(client).updateStatus(applicationId, "applied", "rejected"))
      .resolves.toBeNull();
  });

  it("maps provider failures to the safe repository error", async () => {
    const { client } = fakeClient({ select: { error: { code: "42501" } } });
    await expect(createStatusTransitionWriter(client).updateStatus(applicationId, "applied", "rejected"))
      .rejects.toMatchObject({ name: "ApplicationRepositoryError", code: "42501" });
  });

  it("projects history fields and orders by transition order", async () => {
    const row = {
      id: "history-1",
      status: "applied",
      changed_at: "2026-12-08T10:00:00.000Z",
      transition_order: 4,
    };
    const { client, calls } = fakeClient({ select: { data: [row] } });
    await expect(createStatusHistoryReader(client).list(applicationId)).resolves.toEqual([{
      id: row.id,
      status: row.status,
      changedAt: row.changed_at,
      transitionOrder: row.transition_order,
    }]);
    expect(calls).toContainEqual(["from", ["status_history"]]);
    expect(calls).toContainEqual(["eq", ["application_id", applicationId]]);
    expect(calls).toContainEqual(["order", ["transition_order", { ascending: true }]]);
    expect(calls).toContainEqual(["select", ["id, status, changed_at, transition_order"]]);
  });

  it("returns an empty history list when no rows are visible", async () => {
    const { client } = fakeClient({ select: { data: null } });
    await expect(createStatusHistoryReader(client).list(applicationId)).resolves.toEqual([]);
  });
});

describe("conversation note repositories", () => {
  const applicationId = "11111111-1111-4111-8111-111111111111";
  const note = {
    id: "note-1",
    application_id: applicationId,
    note: "Discussed salary",
    noted_at: "2026-12-03T10:20:00.000Z",
  };

  it("lists explicit note columns in deterministic newest-first order", async () => {
    const { client, calls } = fakeClient({ select: { data: [note] } });
    await expect(createConversationNoteReader(client).list(applicationId)).resolves.toEqual([{
      id: note.id,
      applicationId,
      note: note.note,
      notedAt: note.noted_at,
    }]);
    expect(calls).toContainEqual(["from", ["conversation_notes"]]);
    expect(calls.find(([name]) => name === "select")?.[1][0]).toBe("id, application_id, user_id, note, noted_at");
    expect(calls.filter(([name]) => name === "order").map(([, args]) => args)).toEqual([
      ["noted_at", { ascending: false }],
      ["id", { ascending: false }],
    ]);
  });

  it("returns an empty list and maps read failures safely", async () => {
    const empty = fakeClient({ select: { data: null } });
    await expect(createConversationNoteReader(empty.client).list(applicationId)).resolves.toEqual([]);
    const failed = fakeClient({ select: { error: { code: "42501" } } });
    await expect(createConversationNoteReader(failed.client).list(applicationId)).rejects.toMatchObject({
      name: "ApplicationRepositoryError",
      message: "Application repository operation failed",
      code: "42501",
    });
  });

  it("checks application visibility and maps missing rows to false", async () => {
    const visible = fakeClient({ select: { data: { id: applicationId } } });
    await expect(createApplicationVisibilityReader(visible.client).isVisible(applicationId)).resolves.toBe(true);
    const missing = fakeClient({ select: { data: null } });
    await expect(createApplicationVisibilityReader(missing.client).isVisible(applicationId)).resolves.toBe(false);
  });

  it("inserts only authenticated ownership and note fields", async () => {
    const { client, calls } = fakeClient({ select: { data: note } });
    await expect(createConversationNoteWriter(client).insert({
      applicationId,
      userId: "user-1",
      note: note.note,
      notedAt: note.noted_at,
    })).resolves.toEqual({ id: note.id, applicationId, note: note.note, notedAt: note.noted_at });
    expect(calls).toContainEqual(["insert", [{
      application_id: applicationId,
      user_id: "user-1",
      note: note.note,
      noted_at: note.noted_at,
    }]]);
    expect(calls).toContainEqual(["select", ["id, application_id, user_id, note, noted_at"]]);
  });

  it("maps note insert provider and empty-row failures safely", async () => {
    const failed = fakeClient({ select: { error: { code: "42501" } } });
    await expect(createConversationNoteWriter(failed.client).insert({ applicationId, userId: "user-1", note: "x", notedAt: note.noted_at })).rejects.toMatchObject({ code: "42501" });
    const empty = fakeClient({ select: { data: null } });
    await expect(createConversationNoteWriter(empty.client).insert({ applicationId, userId: "user-1", note: "x", notedAt: note.noted_at })).rejects.toBeInstanceOf(ApplicationRepositoryError);
  });
});

describe("createProfileTimeZoneReader", () => {
  it("returns the profile time zone", async () => {
    const { client, calls } = fakeClient({ select: { data: { timezone: "Asia/Bangkok" } } });
    expect(await createProfileTimeZoneReader(client, "user-1").getTimeZone()).toBe("Asia/Bangkok");
    expect(calls).toContainEqual(["eq", ["id", "user-1"]]);
  });

  it("returns null when the profile row is missing", async () => {
    const { client } = fakeClient({ select: { data: null } });
    expect(await createProfileTimeZoneReader(client, "user-1").getTimeZone()).toBeNull();
  });

  it("throws on a query error", async () => {
    const { client } = fakeClient({ select: { error: { code: "XX000" } } });
    await expect(createProfileTimeZoneReader(client, "user-1").getTimeZone()).rejects.toBeInstanceOf(ApplicationRepositoryError);
  });
});
