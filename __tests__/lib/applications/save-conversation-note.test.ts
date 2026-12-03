import { beforeEach, describe, expect, it, vi } from "vitest";

import { APPLICATION_EVENTS } from "@/lib/applications/log";
import { saveConversationNote } from "@/lib/applications/save-conversation-note";

const APPLICATION_ID = "11111111-1111-4111-8111-111111111111";
const USER_ID = "owner-1";
const NOW = new Date("2026-11-20T10:20:00.000Z");
const values = { note: " Discussed salary ", noted_at_date: "2026-11-20" };

describe("saveConversationNote", () => {
  const insert = vi.fn();
  const isVisible = vi.fn();
  const createWriter = vi.fn(() => ({ insert }));
  const getTimeZone = vi.fn(async () => "Europe/Stockholm");
  const now = vi.fn(() => NOW);
  const log = vi.fn();
  const revalidate = vi.fn();
  const dependencies = { visibilityReader: { isVisible }, createWriter, getTimeZone, now, log, revalidate };

  beforeEach(() => {
    vi.clearAllMocks();
    isVisible.mockResolvedValue(true);
    insert.mockResolvedValue({ id: "note-1" });
  });

  it("normalizes and saves today's note at the captured instant", async () => {
    const state = await saveConversationNote(dependencies, { applicationId: APPLICATION_ID, userId: USER_ID, values });
    expect(state).toEqual({ status: "success", today: "2026-11-20" });
    expect(insert).toHaveBeenCalledWith({ applicationId: APPLICATION_ID, userId: USER_ID, note: "Discussed salary", notedAt: NOW.toISOString() });
    expect(revalidate).toHaveBeenCalledWith(`/applications/${APPLICATION_ID}`);
  });

  it("checks visibility before constructing the writer", async () => {
    isVisible.mockResolvedValue(false);
    const state = await saveConversationNote(dependencies, { applicationId: APPLICATION_ID, userId: USER_ID, values });
    expect(state).toMatchObject({ status: "error", values });
    expect(createWriter).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledWith(APPLICATION_EVENTS.conversationNoteNotFound);
  });

  it("rejects invalid input without checking visibility or revalidating", async () => {
    const state = await saveConversationNote(dependencies, { applicationId: APPLICATION_ID, userId: USER_ID, values: { ...values, note: "   " } });
    expect(state).toMatchObject({ status: "invalid", values: { ...values, note: "   " } });
    expect(isVisible).not.toHaveBeenCalled();
    expect(getTimeZone).not.toHaveBeenCalled();
    expect(revalidate).not.toHaveBeenCalled();
  });

  it("retains submitted values and safely logs provider failures", async () => {
    insert.mockRejectedValue({ code: "PGRST000", message: "secret provider detail" });
    const state = await saveConversationNote(dependencies, { applicationId: APPLICATION_ID, userId: USER_ID, values });
    expect(state).toEqual({ status: "error", values });
    expect(log).toHaveBeenCalledWith(APPLICATION_EVENTS.conversationNoteSaveFailed, { code: "PGRST000" });
    expect(JSON.stringify(state)).not.toContain("secret provider detail");
  });

  it("uses the timezone seam for backdated notes", async () => {
    getTimeZone.mockResolvedValue("UTC");
    await saveConversationNote(dependencies, { applicationId: APPLICATION_ID, userId: USER_ID, values: { ...values, noted_at_date: "2026-11-19" } });
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ notedAt: "2026-11-19T12:00:00.000Z" }));
  });
});
