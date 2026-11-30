import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { RecruiterContactCard } from "@/app/(protected)/applications/[id]/_components/RecruiterContactCard";
import type { RecruiterContactFormState } from "@/lib/applications/types";
import { RECRUITER_TOAST_DISMISS_MS } from "@/lib/applications/limits";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const CONTACT = { recruiterName: "Anna Svensson", recruiterContact: "anna@example.com" };

function submitReturning(result: RecruiterContactFormState) {
  return vi.fn(async () => result);
}

describe("RecruiterContactCard", () => {
  it("renders the empty state and opens an accessible add dialog", async () => {
    const user = userEvent.setup();
    render(<RecruiterContactCard applicationId="app-1" contact={{ recruiterName: null, recruiterContact: null }} />);

    expect(screen.getByText("No recruiter saved")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Add recruiter" }));
    expect(screen.getByRole("dialog", { name: "Edit recruiter" })).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "Recruiter name" }).getAttribute("aria-describedby")).toBeNull();
    expect(document.body.style.overflow).toBe("hidden");
  });

  it("renders initials, name-only copy, and an edit trigger", () => {
    render(<RecruiterContactCard applicationId="app-1" contact={{ recruiterName: "Maja Nilsson", recruiterContact: null }} />);
    expect(screen.getByText("MN")).toBeTruthy();
    expect(screen.getByText("No contact details saved")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Edit recruiter" })).toBeTruthy();
  });

  it("keeps a legacy contact-only row visible with safe fallback text", () => {
    render(<RecruiterContactCard applicationId="app-1" contact={{ recruiterName: null, recruiterContact: "anna@example.com" }} />);
    expect(screen.getByText("?")).toBeTruthy();
    expect(screen.getByText("No recruiter name saved")).toBeTruthy();
    expect(screen.getByText("anna@example.com")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Edit recruiter" })).toBeTruthy();
    expect(screen.queryByText("No recruiter saved")).toBeNull();
  });

  it("submits a replacement, closes the dialog, updates the card, and shows the toast", async () => {
    const user = userEvent.setup();
    const timeoutSpy = vi.spyOn(window, "setTimeout");
    const submit = submitReturning({ status: "success", contact: CONTACT });
    render(<RecruiterContactCard applicationId="app-1" contact={{ recruiterName: "Old Name", recruiterContact: "old" }} submit={submit} />);

    await user.click(screen.getByRole("button", { name: "Edit recruiter" }));
    await user.clear(screen.getByRole("textbox", { name: "Recruiter name" }));
    await user.type(screen.getByRole("textbox", { name: "Recruiter name" }), "Anna Svensson");
    await user.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByText("anna@example.com")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toContain("Changes saved");
    expect(timeoutSpy).toHaveBeenCalledWith(expect.any(Function), RECRUITER_TOAST_DISMISS_MS);
    timeoutSpy.mockRestore();
    expect(submit).toHaveBeenCalledOnce();
  });

  it("keeps values and links invalid fields after a failed submission", async () => {
    const user = userEvent.setup();
    const submit = submitReturning({ status: "invalid", errors: { recruiter_name: "Name is required" }, values: { recruiter_name: "", recruiter_contact: "phone" } });
    render(<RecruiterContactCard applicationId="app-1" contact={{ recruiterName: null, recruiterContact: null }} submit={submit} />);
    await user.click(screen.getByRole("button", { name: "Add recruiter" }));
    await user.type(screen.getByRole("textbox", { name: "Contact details" }), "phone");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect((await screen.findAllByText("Name is required")).length).toBeGreaterThan(0);
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect((screen.getByRole("textbox", { name: "Contact details" }) as HTMLInputElement).value).toBe("phone");
    expect(screen.getByRole("textbox", { name: "Recruiter name" }).getAttribute("aria-invalid")).toBe("true");
  });

  it("keeps the editor open with Retry after a persistence failure", async () => {
    const user = userEvent.setup();
    let attempts = 0;
    const submit = vi.fn(async () => {
      attempts += 1;
      return attempts === 1
        ? { status: "error" as const, values: { recruiter_name: "Anna", recruiter_contact: "phone" } }
        : { status: "success" as const, contact: CONTACT };
    });
    render(<RecruiterContactCard applicationId="app-1" contact={{ recruiterName: null, recruiterContact: null }} submit={submit} />);
    await user.click(screen.getByRole("button", { name: "Add recruiter" }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText(/couldn't save recruiter details/i)).toBeTruthy();
    expect((screen.getByRole("textbox", { name: "Recruiter name" }) as HTMLInputElement).value).toBe("Anna");
    await user.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(submit).toHaveBeenCalledTimes(2);
  });

  it("restores focus to the trigger after Cancel and supports clear-to-null", async () => {
    const user = userEvent.setup();
    const submit = submitReturning({ status: "success", contact: { recruiterName: null, recruiterContact: null } });
    render(<RecruiterContactCard applicationId="app-1" contact={CONTACT} submit={submit} />);
    const trigger = screen.getByRole("button", { name: "Edit recruiter" });
    await user.click(trigger);
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(document.activeElement).toBe(trigger);
    expect(document.body.style.overflow).toBe("");

    await user.click(trigger);
    await user.clear(screen.getByRole("textbox", { name: "Recruiter name" }));
    await user.clear(screen.getByRole("textbox", { name: "Contact details" }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.getByText("No recruiter saved")).toBeTruthy());
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it("disables Save while the action is pending and closes on Escape", async () => {
    const user = userEvent.setup();
    let resolve: ((state: RecruiterContactFormState) => void) | undefined;
    const submit = vi.fn(() => new Promise<RecruiterContactFormState>((done) => { resolve = done; }));
    render(<RecruiterContactCard applicationId="app-1" contact={CONTACT} submit={submit} />);
    const trigger = screen.getByRole("button", { name: "Edit recruiter" });
    await user.click(trigger);
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect((screen.getByRole("button", { name: /saving/i }) as HTMLButtonElement).disabled).toBe(true);
    resolve?.({ status: "success", contact: CONTACT });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    await user.click(trigger);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
});
