---
change_id: story-1-7-record-rejection-reason-and-feedback
title: Record rejection reason and feedback
status: planned
created: 2026-12-06
updated: 2026-12-06
archived_at: null
---

## Notes

# Story 1.7 — Record Rejection Reason and Feedback

## User Story Statement

**As a** Job Seeker,
**I want** to record the rejection reason or feedback I received from the company,
**so that** I know why I didn't make it and at which round, and can improve my CV or interviews next time.

## Context & Background

Split from F1-S2. This is the final outcome of an application, unlike the in-progress conversation notes, so it is shown separately. Decided (Natta, 16 Nov 2026) that the rejection reason is kept for analysis — never deleted if the status changes later. The purpose is to know **why I didn't make it** (Natta, 16 Nov 2026) — which also means knowing which round it happened at. That is derived automatically from the status before "Rejected" in `status_history`, so the user doesn't have to enter it.

## Acceptance Criteria

#### Happy Path

- **Given** the application is in status "Rejected"
  **When** the user enters the reason "Looking for someone with Kubernetes experience" and saves
  **Then** the reason is shown under a "Reason / Feedback" heading, separate from conversation notes
- **Given** the application moved from "Technical Test" to "Rejected"
  **When** the user opens the detail page
  **Then** the "Reason / Feedback" section automatically shows "Did not pass: Technical Test" alongside the reason the user entered

#### Edge Cases

- **Given** the company rejected without giving a reason
  **When** the user leaves the reason empty
  **Then** the section shows "No feedback received" instead of a blank
- **Given** an application with a saved rejection reason
  **When** its status changes from "Rejected" to another status (e.g. the company gets back in touch)
  **Then** the original reason is kept in full, never deleted, and still shown on the detail page
- **Given** the application is not in status "Rejected"
  **When** the user opens the detail page
  **Then** the rejection reason input is not shown (it appears only when the status is "Rejected")

## Dependencies

- Story 1.4
- **F2-S1** Move Application Status via Kanban Board (the "Rejected" status must exist first)

## Out of Scope

- Showing analysis of rejection reasons on the Dashboard — this story only stores the data ready for analysis; an analysis view needs a new story in Feature 5 if wanted
- In-progress feedback that isn't a rejection (e.g. feedback after a first-round interview) → use conversation notes in Story 1.6

## Decisions

- ~~Keep or delete the reason when the status moves away from "Rejected"?~~ **Decided (Natta, 16 Nov 2026):** keep it for analysis
- The reason input shows only when the status is "Rejected". **Decided:** confirmed by the plan; saved feedback remains readable after the status changes away from "Rejected".

---
