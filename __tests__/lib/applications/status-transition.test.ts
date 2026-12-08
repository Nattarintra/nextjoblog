import { beforeEach, describe, expect, it, vi } from "vitest";

import { APPLICATION_EVENTS } from "@/lib/applications/log";
import { APPLICATIONS_PATH, applicationDetailPath } from "@/lib/applications/paths";
import { moveApplicationStatus } from "@/lib/applications/status-transition";

const APPLICATION_ID = "11111111-1111-4111-8111-111111111111";
const baseInput = {
  applicationId: APPLICATION_ID,
  expectedStatus: "applied",
  targetStatus: "interview_scheduled",
  userId: "owner-1",
};

describe("moveApplicationStatus", () => {
  const updateStatus = vi.fn();
  const writer = { updateStatus };
  const log = vi.fn();
  const revalidate = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    updateStatus.mockResolvedValue({ status: "interview_scheduled" });
  });

  it("validates input, writes conditionally, and revalidates list and detail paths", async () => {
    await expect(moveApplicationStatus({ writer, log, revalidate }, baseInput)).resolves.toEqual({ status: "success" });
    expect(updateStatus).toHaveBeenCalledWith(APPLICATION_ID, "applied", "interview_scheduled");
    expect(revalidate).toHaveBeenNthCalledWith(1, APPLICATIONS_PATH);
    expect(revalidate).toHaveBeenNthCalledWith(2, applicationDetailPath(APPLICATION_ID));
  });

  it("treats a same-status move as a successful writer-backed no-op", async () => {
    updateStatus.mockResolvedValue({ status: "applied" });
    await expect(moveApplicationStatus({ writer, log, revalidate }, {
      ...baseInput,
      expectedStatus: "applied",
      targetStatus: "applied",
    })).resolves.toEqual({ status: "success" });
    expect(updateStatus).toHaveBeenCalledWith(APPLICATION_ID, "applied", "applied");
  });

  it("returns invalid state without writing for malformed ids or statuses", async () => {
    const result = await moveApplicationStatus({ writer, log, revalidate }, {
      ...baseInput,
      applicationId: "bad",
      expectedStatus: "unknown",
      targetStatus: "also-unknown",
    });
    expect(result).toMatchObject({ status: "invalid" });
    expect(updateStatus).not.toHaveBeenCalled();
    expect(revalidate).not.toHaveBeenCalled();
  });

  it("returns a safe error for missing identity, stale/inaccessible rows, and provider failures", async () => {
    await expect(moveApplicationStatus({ writer, log, revalidate }, { ...baseInput, userId: "" })).resolves.toEqual({
      status: "error",
      values: expect.objectContaining({ applicationId: APPLICATION_ID }),
    });
    expect(log).toHaveBeenCalledWith(APPLICATION_EVENTS.statusTransitionMissingUserId);

    updateStatus.mockResolvedValueOnce(null);
    await expect(moveApplicationStatus({ writer, log, revalidate }, baseInput)).resolves.toMatchObject({ status: "error" });
    expect(log).toHaveBeenCalledWith(APPLICATION_EVENTS.statusTransitionNotFound);

    updateStatus.mockRejectedValueOnce({ code: "PGRST000", message: "secret" });
    const failed = await moveApplicationStatus({ writer, log, revalidate }, baseInput);
    expect(failed).toMatchObject({ status: "error" });
    expect(log).toHaveBeenCalledWith(APPLICATION_EVENTS.statusTransitionSaveFailed, { code: "PGRST000" });
    expect(JSON.stringify(failed)).not.toContain("secret");
  });
});
