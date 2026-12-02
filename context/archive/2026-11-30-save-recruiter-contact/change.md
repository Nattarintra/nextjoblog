---
change_id: save-recruiter-contact
title: Save recruiter contact details on an application
status: archived
created: 2026-11-30
updated: 2026-12-01
archived_at: 2026-12-01T20:36:17Z
---

## Notes

# Story 1.5 — Save Recruiter Contact

## User Story Statement

**As a** Job Seeker,
**I want** to save the name and contact details of the recruiter or hiring manager on an application,
**so that** I know who to contact when it's time to follow up, without digging through email.

## Context & Background

Split from F1-S2. Stores **one contact per application** (Natta, 16 Nov 2026), matching the current schema (`recruiter_name`, `recruiter_contact`).

## Acceptance Criteria

#### Happy Path

- **Given** the user opens an existing application
  **When** they enter the name "Anna Svensson" and an email/phone number and click Save
  **Then** the contact is shown on that application's detail page
- **Given** the application already has a contact
  **When** the user edits the name or contact details and saves
  **Then** the new data replaces the old

#### Edge Cases

- **Given** the user only knows the recruiter's name, not their contact details
  **When** they enter only the name and save
  **Then** the system saves successfully

#### Error Handling

- **Given** the user enters contact details but no name
  **When** they click Save
  **Then** the system says a name is required and does not save until it is fixed

## Dependencies

- Story 1.1, 1.4 (needs the detail page to show it)

## Out of Scope

- Sending email or contacting the recruiter from within the app
- Multiple contacts per application (e.g. a separate recruiter and hiring manager) — if needed later, requires a separate `contacts` table and a new story

## Open Questions

- ~~Support multiple contacts per application?~~ **Decided (Natta, 16 Nov 2026):** one contact for now
