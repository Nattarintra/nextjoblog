import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ConversationNotesCard } from "@/app/(protected)/applications/[id]/_components/ConversationNotesCard";
import type { ConversationNoteFormState } from "@/lib/applications/types";

afterEach(cleanup);

const notes = [
  { id: "2", applicationId: "app", note: "Latest discussion", notedAt: "2026-11-20T10:20:00.000Z" },
  { id: "1", applicationId: "app", note: "Earlier discussion", notedAt: "2026-11-19T12:00:00.000Z" },
];

function renderCard(submit: (state: ConversationNoteFormState, data: FormData) => Promise<ConversationNoteFormState>) {
  return render(<ConversationNotesCard applicationId="app" notes={notes} timeZone="Europe/Stockholm" today="2026-11-20" submit={submit} />);
}

describe("ConversationNotesCard", () => {
  it("renders semantic, newest-first notes and disables empty submission", () => {
    renderCard(vi.fn());
    expect(screen.getByRole("heading", { name: "Conversation notes" })).toBeTruthy();
    expect(screen.getByPlaceholderText("What did you talk about?")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Add note" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole("list", { name: "Conversation notes" }).textContent).toMatch(/Latest discussion.*Earlier discussion/);
    expect(screen.getAllByRole("time")).toHaveLength(2);
  });

  it("enables valid input and submits the selected date", async () => {
    const user = userEvent.setup();
    const submit = vi.fn(async (_state, data) => ({ status: "success" as const, today: "2026-11-20", received: data } as never));
    renderCard(submit);
    await user.type(screen.getByRole("textbox", { name: "Add a note" }), "Discussed salary");
    await user.click(screen.getByRole("button", { name: /note date/i }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: /19th/i }));
    expect((screen.getByRole("button", { name: "Add note" }) as HTMLButtonElement).disabled).toBe(false);
    await user.click(screen.getByRole("button", { name: "Add note" }));
    await waitFor(() => expect(submit).toHaveBeenCalledOnce());
    const submitted = submit.mock.calls[0][1] as FormData;
    expect(submitted.get("note")).toBe("Discussed salary");
    expect(submitted.get("noted_at_date")).toBe("2026-11-19");
  });

  it("retains failed values and retries the same form", async () => {
    const user = userEvent.setup();
    let attempts = 0;
    const submit = vi.fn(async () => {
      attempts += 1;
      return attempts === 1
        ? { status: "error" as const, values: { note: "Retain this", noted_at_date: "2026-11-19" } }
        : { status: "success" as const, today: "2026-11-20" };
    });
    renderCard(submit);
    await user.type(screen.getByRole("textbox", { name: "Add a note" }), "Retain this");
    await user.click(screen.getByRole("button", { name: "Add note" }));
    expect(await screen.findByText(/couldn't save the note/i)).toBeTruthy();
    expect((screen.getByRole("textbox", { name: "Add a note" }) as HTMLTextAreaElement).value).toBe("Retain this");
    await user.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(submit).toHaveBeenCalledTimes(2));
    expect((screen.getByRole("textbox", { name: "Add a note" }) as HTMLTextAreaElement).value).toBe("");
  });

  it("resets the date after consecutive successful saves", async () => {
    const user = userEvent.setup();
    const submit = vi.fn(async (_state, data) => ({
      status: "success" as const,
      today: "2026-11-20",
      received: data,
    } as never));
    renderCard(submit);

    await user.type(screen.getByRole("textbox", { name: "Add a note" }), "Backdated note");
    await user.click(screen.getByRole("button", { name: /note date/i }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: /19th/i }));
    await user.click(screen.getByRole("button", { name: "Add note" }));
    await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));

    await user.type(screen.getByRole("textbox", { name: "Add a note" }), "Current note");
    await user.click(screen.getByRole("button", { name: "Add note" }));
    await waitFor(() => expect(submit).toHaveBeenCalledTimes(2));

    expect((submit.mock.calls[1][1] as FormData).get("noted_at_date")).toBe("2026-11-20");
  });

  it("disables the composer while saving", async () => {
    const user = userEvent.setup();
    let resolve: ((state: ConversationNoteFormState) => void) | undefined;
    const submit = vi.fn(() => new Promise<ConversationNoteFormState>((done) => { resolve = done; }));
    renderCard(submit);
    await user.type(screen.getByRole("textbox", { name: "Add a note" }), "Pending note");
    await user.click(screen.getByRole("button", { name: "Add note" }));
    expect((screen.getByRole("button", { name: /saving/i }) as HTMLButtonElement).disabled).toBe(true);
    resolve?.({ status: "success", today: "2026-11-20" });
    await waitFor(() => expect(screen.getByRole("button", { name: "Add note" })).toBeTruthy());
  });
});
