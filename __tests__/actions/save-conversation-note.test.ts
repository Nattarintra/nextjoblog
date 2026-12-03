import { beforeEach, describe, expect, it, vi } from "vitest";

import { APPLICATION_EVENTS } from "@/lib/applications/log";
import { createSaveConversationNoteAction } from "@/lib/applications/save-conversation-note-action";

const APPLICATION_ID = "11111111-1111-4111-8111-111111111111";
const USER_ID = "owner-1";

function formData(overrides: Record<string, string> = {}) {
  const data = new FormData();
  for (const [key, value] of Object.entries({ application_id: APPLICATION_ID, note: "Discussed salary", noted_at_date: "2026-11-20", user_id: "attacker", ...overrides })) data.set(key, value);
  return data;
}

describe("save conversation note action", () => {
  const insert = vi.fn();
  const isVisible = vi.fn();
  const createVisibilityReader = vi.fn(() => ({ isVisible }));
  const createWriter = vi.fn(() => ({ insert }));
  const requireSession = vi.fn();
  const getTimeZone = vi.fn(async () => "Europe/Stockholm");
  const log = vi.fn();
  const revalidate = vi.fn();
  const action = createSaveConversationNoteAction({ requireSession, createVisibilityReader, createWriter, getTimeZone, now: () => new Date("2026-11-20T10:20:00Z"), log, revalidate });

  beforeEach(() => {
    vi.clearAllMocks();
    requireSession.mockResolvedValue({ status: "authenticated", claims: { sub: USER_ID } });
    isVisible.mockResolvedValue(true);
    insert.mockResolvedValue({ id: "note-1" });
  });

  it("saves with verified ownership and ignores posted user_id", async () => {
    await expect(action(undefined, formData())).resolves.toMatchObject({ status: "success" });
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ userId: USER_ID }));
    expect(createWriter).toHaveBeenCalledOnce();
    expect(revalidate).toHaveBeenCalledWith(`/applications/${APPLICATION_ID}`);
  });

  it("does not construct persistence dependencies for malformed ids or invalid input", async () => {
    await action(undefined, formData({ application_id: "not-a-uuid" }));
    expect(createVisibilityReader).not.toHaveBeenCalled();
    await action(undefined, formData({ note: "   " }));
    expect(createWriter).not.toHaveBeenCalled();
  });

  it("retains values after verification failure and missing claims", async () => {
    requireSession.mockResolvedValueOnce({ status: "verification_failed" });
    expect(await action(undefined, formData())).toMatchObject({ status: "error", values: { note: "Discussed salary" } });
    requireSession.mockResolvedValueOnce({ status: "authenticated", claims: {} });
    expect(await action(undefined, formData())).toMatchObject({ status: "error" });
    expect(log).toHaveBeenCalledWith(APPLICATION_EVENTS.conversationNoteMissingUserId);
  });

  it("maps timezone and visibility failures to safe retained errors", async () => {
    getTimeZone.mockRejectedValue(new Error("secret timezone provider"));
    const state = await action(undefined, formData());
    expect(state).toEqual({ status: "error", values: { note: "Discussed salary", noted_at_date: "2026-11-20" } });
    expect(JSON.stringify(state)).not.toContain("secret timezone provider");
    getTimeZone.mockResolvedValue("Europe/Stockholm");
    isVisible.mockResolvedValue(false);
    expect(await action(undefined, formData())).toMatchObject({ status: "error" });
    expect(log).toHaveBeenCalledWith(APPLICATION_EVENTS.conversationNoteNotFound);
  });
});
