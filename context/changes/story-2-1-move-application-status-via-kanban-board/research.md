---
date: 2026-12-06T23:38:10+01:00
researcher: Natta
git_commit: 21ed89b43f4e93800f6278be11d2f1312f1ae57c
branch: story-1-7-record-rejection-reason-and-feedback
repository: nextjoblog
topic: "Research F2-S1 — Move application status via Kanban board"
tags: [research, codebase, applications, kanban, status-history, supabase, rls, testing]
status: complete
last_updated: 2026-12-06
last_updated_by: Natta
---

# Research: F2-S1 — Move application status via Kanban board

**Date**: 2026-12-06T23:38:10+01:00  
**Researcher**: Natta  
**Git Commit**: `21ed89b43f4e93800f6278be11d2f1312f1ae57c`  
**Branch**: `story-1-7-record-rejection-reason-and-feedback`  
**Repository**: `nextjoblog`

## Research Question

Determine the existing status model, Kanban design contract, persistence and RLS constraints, reusable application UI/action patterns, and the exact history-reader contract required to implement F2-S1 and unblock Story 1.7.

## Summary

F2-S1 does not exist beyond its change stub. The application status union and display labels already exist, and the list page already loads status-bearing application summaries, but there is no board, status writer, transition action, or history reader.

The design requires a List/Board switch, cards grouped by status, drag-and-drop plus an overflow-menu alternative, and skipped statuses. The mockup shows seven columns, while the domain defines eleven statuses; this must be resolved before planning.

The existing database already has `applications.status` and `status_history`, plus an insert trigger for the initial history row. Later transitions need a database-owned atomic mechanism. The safest fit is an `AFTER UPDATE OF status` trigger that appends exactly one row only for a real status change. Direct client writes to `status_history` should be removed or restricted because the current `FOR ALL` policy scopes rows by their posted `user_id` but does not independently verify the application relationship.

The history reader must return complete owner-scoped history in canonical transition order. `(changed_at, id)` is deterministic but UUID `id` is not semantic ordering for equal timestamps. F2-S1 should add a database-generated monotonic transition order, or explicitly treat equal-time legacy rows as ambiguous.

## Detailed Findings

### Status model and design

- `ApplicationStatus` already defines eleven canonical values: `interested`, `preparing`, `applied`, `recruiter_contacted`, `interview_scheduled`, `technical_test`, `reference_check`, `offer_received`, `rejected`, and `withdrawn` (`lib/applications/types.ts:1-14`).
- Shared labels and tones are centralized in `lib/applications/status.ts:3-18`.
- The Kanban design shows seven visible columns: Interested, Applied, Recruiter Responded, Interview Scheduled, Technical Test, Offer Received, and Rejected (`supabase/docs/nextjoblog-mvp-screens.html:3731-3799`).
- The design explicitly permits skipped statuses and offers both drag-and-drop and an overflow-menu alternative (`supabase/docs/nextjoblog-mvp-screens.html:3790-3799`).
- The board is horizontally scrollable on mobile and is expected to fit roughly five columns before scrolling on desktop (`supabase/docs/nextjoblog-mvp-screens.html:1782-1840`).

### Current application architecture

- The Applications page currently authenticates, loads summaries, and renders only `ApplicationList` (`app/(protected)/applications/page.tsx:27-69`).
- `ApplicationSummary` already contains the board card data: id, title, company, location, posting URL, applied date, and status (`lib/applications/types.ts:103-114`).
- Existing list composition can be retained as the List view. New route-local board components should sit beside `ApplicationList` under `app/(protected)/applications/_components/`.
- Existing primitives provide the required surfaces and accessibility conventions: `Card`, `Button`, `Alert`, `PageHeader`, and `StatusBadge`.
- Recruiter contact is the closest mutation pattern: a thin Server Action adapter, injectable action factory, domain service, focused repository port, retained failed values, safe error mapping, and revalidation (`app/actions/applications.ts:58-82`, `lib/applications/save-recruiter-contact-action.ts:20-61`, `lib/applications/save-recruiter-contact.ts:11-54`, `lib/applications/repository.ts:200-220`).

### Persistence and transaction boundary

- `applications.status` is an enum-backed field and `status_history` stores `application_id`, `user_id`, `status`, and `changed_at` (`supabase/migrations/20260902082510_create_tables.sql:23-69`).
- The existing security-definer insert trigger records the initial status exactly once (`supabase/migrations/20261119100000_application_defaults_and_history_trigger.sql:5-23`). It does not record later status updates.
- F2-S1 should make status changes database-owned and atomic: update the application and append one history row in the same transaction, with no row for same-status updates.
- The history row must derive application ID, user ID, target status, and timestamp from the database transition, not from posted form fields.
- Existing legacy applications may have only a synthetic row at their current status and `created_at`; their original transition order is unrecoverable (`supabase/migrations/20261119110000_backfill_initial_status_history.sql:1-9`).

### RLS and history integrity

- Applications are owner-scoped by `auth.uid() = user_id` (`supabase/migrations/20260902082511_create_rls_policies.sql:9-11`).
- `status_history` currently has a `FOR ALL` policy based only on the history row’s own `user_id` (`supabase/migrations/20260902082511_create_rls_policies.sql:13-15`). A client-controlled insert could therefore attempt to associate its own history row with another application.
- F2-S1 should prevent direct client insert/update/delete of history rows, while retaining owner-scoped reads. The trigger should write history from the application row.

### History-reader contract for downstream stories

The shared contract should be:

```text
StatusHistoryReader.list(applicationId): Promise<StatusHistoryEntry[]>

StatusHistoryEntry = {
  id: string
  status: ApplicationStatus
  changedAt: string
  transitionOrder: number
}
```

The reader must return all owner-visible rows for one application in ascending canonical transition order. Story 1.7 can then find the latest rejected transition and inspect its immediate predecessor without inferring from current status or `created_at`.

The current `(application_id, changed_at)` index is insufficient to establish semantic order when timestamps tie. The planned database-generated monotonic sequence provides canonical order for new transitions; deterministically backfilled legacy rows provide stable storage order but must not be treated as proof of a historical predecessor.

### Testing and E2E infrastructure

- Unit/component tests run with `npm run test:run`; database tests run with `supabase test db`; CI E2E and axe coverage run with `npm run test:e2e` (`docs/applications.md:31-35`).
- CI resets Supabase, runs SQL tests, verifies mirrored migrations, then runs Playwright (`.github/workflows/playwright.yml:81-95`).
- Existing SQL tests cover initial history, RLS reads, and application ownership but do not cover forged history inserts or later transitions (`supabase/tests/database/applications.test.sql:1-180`).
- Existing E2E helpers seed applications as `applied` through the service-role client and have no approved status-transition fixture (`e2e/helpers/supabase-admin.ts:45-68`). New E2E tests must invoke the real transition path or a helper that uses the same database boundary, not fabricate history rows.

## Architecture Insights

- Keep the transition writer separate from `ApplicationWriter`, recruiter contact, and conversation notes; this is a distinct domain capability.
- Prefer a database trigger for history insertion because it guarantees atomicity for Server Actions, imports, and direct database paths and matches the existing initial-history trigger pattern.
- Keep the page as a Server Component that loads summaries and composes either List or Board. Use a client component only for drag/drop/menu interaction and pending/error state.
- Make the overflow menu the accessible keyboard alternative to drag-and-drop. Dragging alone is insufficient for keyboard and assistive-technology users.
- Reuse the canonical status array for column order and shared status display metadata; do not duplicate labels in board components.

## Historical Context

- Archived Story 1.1 deliberately deferred later status changes to Feature 2 (`context/archive/2026-11-17-log-a-new-application-with-required-fields/plan.md:46,93,156`).
- Archived Story 1.4 deferred Kanban, status history, and later application-detail workflows (`context/archive/2026-11-26-view-application-list-and-details/plan.md:27-32`).
- Story 1.7 depends on this work for a complete status-history reader and transition fixture boundary (`context/changes/story-1-7-record-rejection-reason-and-feedback/plan.md:36-45`).

## Code References

- `lib/applications/types.ts:1-14` — canonical status union.
- `lib/applications/status.ts:3-18` — shared status labels and tones.
- `app/(protected)/applications/page.tsx:27-69` — current list-page loading and composition.
- `app/(protected)/applications/_components/ApplicationList.tsx:14-47` — existing list shell.
- `app/(protected)/applications/_components/ApplicationRow.tsx:10-27` — reusable application card content.
- `lib/applications/repository.ts:105-220` — current readers and focused writer patterns.
- `app/actions/applications.ts:58-82` — thin Server Action adapters.
- `supabase/migrations/20260902082510_create_tables.sql:23-69` — applications and history schema.
- `supabase/migrations/20261119100000_application_defaults_and_history_trigger.sql:5-23` — initial-history trigger.
- `supabase/migrations/20260902082511_create_rls_policies.sql:9-15` — current owner policies.
- `supabase/docs/nextjoblog-mvp-screens.html:3718-3799` — Kanban markup and interaction note.
- `supabase/docs/nextjoblog-mvp-screens.html:4069-4085` — story/design development notes.
- `.github/workflows/playwright.yml:81-95` — database, migration, and E2E CI sequence.

## Resolved Questions

1. **Board columns:** expose all eleven canonical statuses in domain order. The design’s seven-column mockup is treated as a visual snapshot; hiding or grouping canonical statuses would allow unsupported or invisible destinations. Use a horizontally scrollable board.
2. **Transition order:** add a bigint `transition_order` backed by a dedicated sequence, deterministically backfill existing rows for stable storage order, then use the sequence default for new rows and index `(application_id, transition_order)`. Legacy rows remain readable but their predecessor semantics are unknown; Story 1.7 must not infer a prior round from them.
3. **Same-status moves:** treat them as successful no-ops from the user’s perspective and write no history row. The UI may provide brief feedback, but it must not report a transition or create duplicate history.
4. **Primary interaction:** make the accessible status menu the canonical mutation path. Native drag/drop is a progressive enhancement that calls the same Server Action and is never required for keyboard or assistive-technology users.

5. **Stale writes and RLS:** require the rendered `expectedStatus` in the transition request and update only when `id` and current status match. Replace the existing `FOR ALL` history policy with `SELECT`-only ownership and revoke direct client history writes; the security-definer trigger is the sole write path.

These decisions are reflected in `plan.md` and `plan-brief.md`; no open planning questions remain for F2-S1.
