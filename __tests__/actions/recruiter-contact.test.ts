import { beforeEach, describe, expect, it, vi } from "vitest";

import { APPLICATION_EVENTS } from "@/lib/applications/log";
import { createSaveRecruiterContactAction } from "@/lib/applications/save-recruiter-contact-action";

const APPLICATION_ID = "11111111-1111-4111-8111-111111111111";
const USER_ID = "owner-1";

function formData(overrides: Record<string, string> = {}): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries({
    application_id: APPLICATION_ID,
    recruiter_name: "Anna Svensson",
    recruiter_contact: "anna@example.com",
    user_id: "attacker",
    ...overrides,
  })) data.set(key, value);
  return data;
}

describe("save recruiter contact action", () => {
  const updateRecruiterContact = vi.fn();
  const createWriter = vi.fn(() => ({ updateRecruiterContact }));
  const requireSession = vi.fn();
  const log = vi.fn();
  const revalidate = vi.fn();
  const action = createSaveRecruiterContactAction({
    requireSession,
    createWriter,
    log,
    revalidate,
  });

  beforeEach(() => {
    vi.clearAllMocks();
    requireSession.mockResolvedValue({
      status: "authenticated",
      claims: { sub: USER_ID },
    });
    updateRecruiterContact.mockResolvedValue({
      recruiterName: "Anna Svensson",
      recruiterContact: "anna@example.com",
    });
  });

  it("saves with the authenticated session and ignores posted user_id", async () => {
    const state = await action(undefined, formData());

    expect(state).toEqual({
      status: "success",
      contact: { recruiterName: "Anna Svensson", recruiterContact: "anna@example.com" },
    });
    expect(updateRecruiterContact).toHaveBeenCalledWith(APPLICATION_ID, {
      recruiterName: "Anna Svensson",
      recruiterContact: "anna@example.com",
    });
    expect(createWriter).toHaveBeenCalledOnce();
    expect(revalidate).toHaveBeenCalledWith(`/applications/${APPLICATION_ID}`);
  });

  it("supports replacement, name-only values, and clearing both fields", async () => {
    await action(undefined, formData({ recruiter_name: "New Name", recruiter_contact: "phone" }));
    await action(undefined, formData({ recruiter_name: "Only Name", recruiter_contact: "" }));
    await action(undefined, formData({ recruiter_name: "", recruiter_contact: "" }));

    expect(updateRecruiterContact).toHaveBeenNthCalledWith(1, APPLICATION_ID, {
      recruiterName: "New Name",
      recruiterContact: "phone",
    });
    expect(updateRecruiterContact).toHaveBeenNthCalledWith(2, APPLICATION_ID, {
      recruiterName: "Only Name",
      recruiterContact: null,
    });
    expect(updateRecruiterContact).toHaveBeenNthCalledWith(3, APPLICATION_ID, {
      recruiterName: null,
      recruiterContact: null,
    });
  });

  it("rejects contact-only input before creating a writer or writing", async () => {
    const state = await action(undefined, formData({ recruiter_name: "", recruiter_contact: "phone" }));

    expect(state).toMatchObject({ status: "invalid", errors: { recruiter_name: "Name is required" } });
    expect(createWriter).not.toHaveBeenCalled();
    expect(updateRecruiterContact).not.toHaveBeenCalled();
  });

  it("rejects malformed application ids before creating a writer or writing", async () => {
    const state = await action(undefined, formData({ application_id: "not-an-id" }));

    expect(state).toMatchObject({ status: "error", values: { recruiter_name: "Anna Svensson" } });
    expect(log).toHaveBeenCalledWith(APPLICATION_EVENTS.recruiterNotFound);
    expect(createWriter).not.toHaveBeenCalled();
    expect(updateRecruiterContact).not.toHaveBeenCalled();
  });

  it("retains submitted values when persistence fails without exposing the error", async () => {
    updateRecruiterContact.mockRejectedValue({ code: "PGRST000", message: "secret provider detail" });

    const state = await action(undefined, formData());

    expect(state).toEqual({
      status: "error",
      values: { recruiter_name: "Anna Svensson", recruiter_contact: "anna@example.com" },
    });
    expect(log).toHaveBeenCalledWith(APPLICATION_EVENTS.recruiterSaveFailed, { code: "PGRST000" });
    expect(JSON.stringify(state)).not.toContain("secret provider detail");
  });

  it("handles an inaccessible application as a generic error", async () => {
    updateRecruiterContact.mockResolvedValue(null);

    const state = await action(undefined, formData());

    expect(state).toMatchObject({ status: "error", values: { recruiter_name: "Anna Svensson" } });
    expect(log).toHaveBeenCalledWith(APPLICATION_EVENTS.recruiterNotFound);
  });

  it("does not write after session verification fails", async () => {
    requireSession.mockResolvedValue({ status: "verification_failed", loginHref: "/login" });

    const state = await action(undefined, formData());

    expect(state).toMatchObject({ status: "error", values: { recruiter_name: "Anna Svensson" } });
    expect(createWriter).not.toHaveBeenCalled();
  });

  it("does not write when the verified session has no user id", async () => {
    requireSession.mockResolvedValue({ status: "authenticated", claims: {} });

    const state = await action(undefined, formData());

    expect(state).toMatchObject({ status: "error" });
    expect(log).toHaveBeenCalledWith(APPLICATION_EVENTS.recruiterMissingUserId);
    expect(createWriter).not.toHaveBeenCalled();
  });
});
