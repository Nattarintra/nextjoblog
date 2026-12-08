import { beforeEach, describe, expect, it, vi } from "vitest";

import { APPLICATION_EVENTS } from "@/lib/applications/log";
import { createMoveApplicationStatusAction } from "@/lib/applications/move-application-status-action";

const APPLICATION_ID = "11111111-1111-4111-8111-111111111111";

function formData(overrides: Record<string, string> = {}) {
  const data = new FormData();
  for (const [key, value] of Object.entries({
    application_id: APPLICATION_ID,
    expected_status: "applied",
    status: "offer_received",
    user_id: "attacker",
    history_status: "rejected",
    ...overrides,
  })) data.set(key, value);
  return data;
}

describe("move application status action", () => {
  const updateStatus = vi.fn();
  const createWriter = vi.fn(() => ({ updateStatus }));
  const requireSession = vi.fn();
  const log = vi.fn();
  const revalidate = vi.fn();
  const action = createMoveApplicationStatusAction({ requireSession, createWriter, log, revalidate });

  beforeEach(() => {
    vi.clearAllMocks();
    requireSession.mockResolvedValue({ status: "authenticated", claims: { sub: "owner-1" } });
    updateStatus.mockResolvedValue({ status: "offer_received" });
  });

  it("authenticates, ignores posted identity/history fields, and returns success", async () => {
    await expect(action(undefined, formData())).resolves.toEqual({ status: "success" });
    expect(updateStatus).toHaveBeenCalledWith(APPLICATION_ID, "applied", "offer_received");
    expect(updateStatus).not.toHaveBeenCalledWith(expect.anything(), expect.anything(), "rejected");
  });

  it("returns a safe error for verification failure, missing identity, and malformed ids", async () => {
    requireSession.mockResolvedValueOnce({ status: "verification_failed" });
    await expect(action(undefined, formData())).resolves.toMatchObject({ status: "error" });

    requireSession.mockResolvedValueOnce({ status: "authenticated", claims: {} });
    await expect(action(undefined, formData())).resolves.toMatchObject({ status: "error" });
    expect(log).toHaveBeenCalledWith(APPLICATION_EVENTS.statusTransitionMissingUserId);

    await expect(action(undefined, formData({ application_id: "not-a-uuid" }))).resolves.toMatchObject({ status: "error" });
    expect(log).toHaveBeenCalledWith(APPLICATION_EVENTS.statusTransitionNotFound);
    expect(createWriter).not.toHaveBeenCalled();
  });

  it("returns validation errors for malformed canonical statuses before writing", async () => {
    const result = await action(undefined, formData({ expected_status: "not-a-status" }));
    expect(result).toMatchObject({ status: "invalid" });
    expect(updateStatus).not.toHaveBeenCalled();
  });
});
