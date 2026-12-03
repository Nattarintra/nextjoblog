import { describe, expect, it } from "vitest";

import { localDateTimeToUtc } from "@/lib/applications/dates";
import {
  conversationNoteTimestamp,
  formatConversationNoteDateTime,
  normalizeConversationNoteInput,
  sortConversationNotes,
  validateConversationNoteInput,
} from "@/lib/applications/conversation-notes";
import { CONVERSATION_NOTE_BACKDATED_HOUR, MAX_CONVERSATION_NOTE_LENGTH } from "@/lib/applications/limits";
import type { ConversationNote } from "@/lib/applications/types";

const currentInstant = new Date("2026-11-20T10:20:00Z");
const context = { currentInstant, timeZone: "Europe/Stockholm" };

describe("conversation note input", () => {
  it("trims and NFC-normalizes note text and date", () => {
    expect(normalizeConversationNoteInput({ note: "  Cafe\u0301  ", noted_at_date: " 2026-11-19 " })).toEqual({
      note: "Café",
      noted_at_date: "2026-11-19",
    });
  });

  it.each([
    [{ note: "", noted_at_date: "2026-11-20" }, "note"],
    [{ note: "   ", noted_at_date: "2026-11-20" }, "note"],
    [{ note: "hello\nworld", noted_at_date: "2026-11-20" }, "note"],
    [{ note: "x".repeat(MAX_CONVERSATION_NOTE_LENGTH + 1), noted_at_date: "2026-11-20" }, "note"],
    [{ note: "valid", noted_at_date: "2026-02-30" }, "noted_at_date"],
    [{ note: "valid", noted_at_date: "2026-11-21" }, "noted_at_date"],
  ] as const)("rejects invalid %s", (input, field) => {
    expect(validateConversationNoteInput(input, context).errors).toHaveProperty(field);
  });

  it("accepts the maximum length and a backdated note", () => {
    const result = validateConversationNoteInput(
      { note: "x".repeat(MAX_CONVERSATION_NOTE_LENGTH), noted_at_date: "2026-11-19" },
      context,
    );
    expect(result.errors).toEqual({});
  });
});

describe("conversation note timestamps", () => {
  it("persists the exact captured instant for today", () => {
    expect(conversationNoteTimestamp("2026-11-20", context)).toBe(currentInstant.toISOString());
  });

  it("normalizes a backdated date to local noon", () => {
    const result = conversationNoteTimestamp("2026-11-19", context);
    expect(result).toBe(localDateTimeToUtc("2026-11-19", CONVERSATION_NOTE_BACKDATED_HOUR, context.timeZone).toISOString());
  });

  it("handles Stockholm midnight and DST boundaries", () => {
    expect(conversationNoteTimestamp("2026-03-28", { currentInstant: new Date("2026-03-29T10:00:00Z"), timeZone: context.timeZone })).toBe("2026-03-28T11:00:00.000Z");
    expect(conversationNoteTimestamp("2026-03-29", { currentInstant: new Date("2026-03-30T10:00:00Z"), timeZone: context.timeZone })).toBe("2026-03-29T10:00:00.000Z");
  });

  it("formats stored timestamps in the profile timezone", () => {
    expect(formatConversationNoteDateTime("2026-11-20T10:20:00Z", context.timeZone)).toBe("20 Nov 2026, 11:20");
  });
});

describe("sortConversationNotes", () => {
  const note = (id: string, notedAt: string): ConversationNote => ({ id, applicationId: "app", note: id, notedAt });

  it("sorts newest first and uses descending ids for ties without mutating input", () => {
    const input = [note("a", "2026-11-19T12:00:00Z"), note("c", "2026-11-20T10:00:00Z"), note("b", "2026-11-20T10:00:00Z")];
    expect(sortConversationNotes(input).map(({ id }) => id)).toEqual(["c", "b", "a"]);
    expect(input.map(({ id }) => id)).toEqual(["a", "c", "b"]);
  });
});
