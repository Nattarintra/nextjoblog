---
change_id: story-1-6-add-conversation-notes
title: Add conversation notes
status: archived
created: 2026-12-02
updated: 2026-12-03
archived_at: 2026-12-03T20:55:20Z
---

## Notes

# Story 1.6 — Add Conversation Notes

## User Story Statement
**As a** Job Seeker,
**I want** to add dated notes about conversations with the recruiter to an application,
**so that** I remember what was discussed before the next interview round.

## Context & Background
Split from F1-S2. Notes are a time-ordered list (many per application), unlike the contact, which is a single value — stored in the `conversation_notes` table. **Adding a note does not count as an "update"** — it does not restart the 7-day (F3-S4) or 14-day (F3-S7) reminder clocks (Natta, 16 Nov 2026).

## Acceptance Criteria

#### Happy Path
- **Given** the user opens an existing application
  **When** they type the note "Discussed salary, range 45–50k SEK" and click Add
  **Then** the note is saved with the current date and time and shown in the conversation notes section
- **Given** the application has 3 notes
  **When** the user opens the detail page
  **Then** the notes are shown in time order with the most recent at the top

#### Edge Cases
- **Given** the conversation happened yesterday but the user is logging it today
  **When** they change the note's date to yesterday and click Add
  **Then** the note is saved with yesterday's date and sorted by that date

#### Error Handling
- **Given** the note field is empty or only whitespace
  **When** the user tries to click Add
  **Then** the Add button is disabled and no empty note is created
- **Given** saving fails
  **When** the system cannot save
  **Then** the typed text stays in the field, with an error message and a Retry button

## Dependencies
- Story 1.1, 1.4

## Out of Scope
- Editing or deleting notes that have been added *(split into a new story if needed)*

## Open Questions
- Ordering is resolved by the Feature 1 design and research: show the most recent note at the top, with a deterministic secondary order for equal timestamps.
