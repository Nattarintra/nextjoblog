---
date: 2026-12-06T22:54:20+01:00
researcher: Natta
git_commit: a64d017d4bd1465d69c284ba606b828fac8b45cb
branch: story-1-7-record-rejection-reason-and-feedback
repository: nextjoblog
topic: "Research Story 1.7 — Record rejection reason and feedback"
tags: [research, codebase, applications, rejection-feedback, status-history, supabase, testing, accessibility]
status: complete
last_updated: 2026-12-06
last_updated_by: Codex
last_updated_note: "Added follow-up research resolving status-history ownership, repeated and legacy rejection behavior, deterministic ordering, and feedback timestamp semantics."
---

# Research: Story 1.7 — Record rejection reason and feedback

**Date**: 2026-12-06T22:54:20+01:00  
**Researcher**: Natta  
**Git Commit**: `a64d017d4bd1465d69c284ba606b828fac8b45cb`  
**Branch**: `story-1-7-record-rejection-reason-and-feedback`  
**Repository**: `nextjoblog`

## Research Question

Explore Story 1.7, the Applications Feature 1 design section, and the Supabase schema; identify how existing components and architecture can be reused; and define a maintainable, accessible implementation and test strategy with at least 80% coverage, SOLID boundaries, and current Next.js/Tailwind conventions.

The requested schema path `supabase/docs/Nextjoblog-supabase-schema.md` does not exist in this checkout. The available canonical English schema is `supabase/docs/nextjoblog-supabase-schema-en.md`.

## Summary

The database already contains the required nullable `applications.rejection_reason` column, and the schema explicitly requires that it remain unchanged when an application leaves `rejected`. The application code does not yet expose or update that column: `ApplicationDetail`, the detail projection, ports, actions, and UI all omit it.

The feature should be implemented as a focused vertical slice:

1. Extend the application detail read model with `rejection_reason`.
2. Add a narrow rejection-feedback writer port/repository method and a testable Server Action/service, keeping it separate from recruiter contact and conversation notes.
3. Add a route-local `RejectionFeedbackCard` under `[id]/_components/`, inserted between `JobDetailsCard` and `ConversationNotesCard`.
4. Add a pure status-history helper that derives the status immediately before the rejected transition.
5. Add a status-history reader or consume the status-transition story’s history projection. This is a dependency: current code has no status-change writer or history reader, so the “Did not pass: Technical Test” criterion cannot be safely fulfilled until F2-S1 persists those rows.

The repository’s configured minimum is 80% globally and 90% for `lib/applications/**`; new application-domain modules should target the stricter 90% threshold.

## Detailed Findings

### Story and design contract

The story requires feedback to be separate from conversation notes, to show `No feedback received` when empty, to derive the previous round from `status_history`, and to retain the reason after status changes away from `Rejected` (`context/changes/story-1-7-record-rejection-reason-and-feedback/change.md:10-54`).

The focused design section is `supabase/docs/nextjoblog-mvp-screens.html:3093-3716`. The rejected detail template shows:

- a `Reason / feedback` section between the hero and conversation notes;
- a danger-accented card;
- a derived chip such as `Did not pass: Technical Test`;
- the full entered feedback;
- `No feedback received` when empty;
- an add/edit action;
- copy indicating the reason remains even if status changes later (`nextjoblog-mvp-screens.html:3562-3607`, `:4077`).

The section should remain visible when a saved reason exists after the current status changes, but the input/editor should only be available while the current status is `rejected`.

### Current application architecture

The existing module follows clear boundaries documented in `docs/applications.md:5-17`:

- route pages authenticate, load data, and compose components;
- route-private UI lives in `app/(protected)/applications/[id]/_components/`;
- pure domain and view-model logic lives in `lib/applications/`;
- Server Actions are thin adapters in `app/actions/applications.ts`;
- Supabase access is centralized in `lib/applications/repository.ts`;
- shared presentation primitives live in `components/ui/`.

The detail route loads the application, conversation notes, and timezone in parallel, then composes the main and side columns (`app/(protected)/applications/[id]/page.tsx:38-81`). The smallest integration point is immediately after `JobDetailsCard` and before `ConversationNotesCard` (`page.tsx:66-74`). Keep the page as composition only; put normalization, derivation, and mutation orchestration in `lib/applications/`.

### Persistence and data gaps

The schema defines `applications.rejection_reason text` and states it must never be cleared when status changes (`supabase/docs/nextjoblog-supabase-schema-en.md:98-141`). The original table migration also includes the column (`supabase/migrations/20260902082510_create_tables.sql:23-55`). No new column migration is needed.

Current gaps:

- `ApplicationDetail` has no `rejection_reason` (`lib/applications/types.ts:87-114`).
- `DETAIL_COLUMNS` omits it (`lib/applications/repository.ts:29-34`).
- There is no focused rejection writer port; the existing contact writer only owns recruiter fields (`lib/applications/ports.ts:15-18`).
- Existing Server Actions support create, recruiter contact, and conversation notes only (`app/actions/applications.ts:28-83`).
- There is no status-history reader or status-change application flow.

The schema defines `status_history(id, application_id, user_id, status, changed_at)` with an `(application_id, changed_at)` index (`supabase/docs/nextjoblog-supabase-schema-en.md:155-178`). Initial history is inserted by a database trigger (`supabase/migrations/20261119100000_application_defaults_and_history_trigger.sql:5-23`), while older rows are backfilled with their current status at creation time and cannot recover their true original status (`supabase/migrations/20261119110000_backfill_initial_status_history.sql:1-9`).

The prior-round algorithm must therefore be defined against the status-transition story, including repeated rejection cycles, status changes away from and back to rejected, legacy/backfilled history, and equal timestamps. A deterministic tie-breaker such as `id` is advisable because the current index/order does not guarantee one.

### Reusable UI patterns

Reuse existing primitives rather than creating feature-specific visual infrastructure:

- `SectionLabel` provides a semantic heading and optional action (`components/ui/SectionLabel.tsx:3-11`).
- `Card` provides the shared bordered surface and padding (`components/ui/Card.tsx:3-7`).
- `Button` provides focus-visible styling, touch targets, variants, disabled state, and pending labels (`components/ui/Button.tsx:25-61`).
- `FormField` provides label/control IDs, required state, `aria-invalid`, `aria-describedby`, and accessible errors (`components/ui/FormField.tsx:43-94`).
- `Alert` provides danger tone, live-region behavior, and retry actions (`components/ui/Alert.tsx:6-49`).
- `controlClassName` and the textarea pattern in `ConversationNotesCard` are appropriate for multiline feedback (`app/(protected)/applications/[id]/_components/ConversationNotesCard.tsx:27-30`).
- `RecruiterContactCard`/`RecruiterContactEditor` are the closest mutation pattern for injected submit functions, action state, retained failed values, retry, toast, focus, and modal/editor separation (`app/(protected)/applications/[id]/_components/RecruiterContactCard.tsx:18-77`).
- `StatusBadge` already renders the shared rejected danger tone (`components/ui/StatusBadge.tsx:5-19`).

Recommended component contract:

```text
RejectionFeedbackCard
  section + SectionLabel action
  derived round chip (read-only)
  saved feedback or “No feedback received”
  rejected-only editor
  Alert retry/error state
```

Use a real `Button` for Add/Edit, not styled text. Keep the derived round read-only. Wrap the card in a labelled `<section>`, use a multiline `<textarea>` through `FormField`, retain submitted values on errors, and announce failures through `Alert`.

### Next.js and Tailwind conventions

The installed Next.js 16.3.4 documentation confirms that route-specific files can be colocated safely under `app`, `_components` is a private non-route folder, and `(protected)` is a route group omitted from the URL (`node_modules/next/dist/docs/01-app/01-getting-started/02-project-structure.md:53-100,221-255,257-303`). The existing location is therefore the correct one for `RejectionFeedbackCard`.

Keep the detail page as an async Server Component and the editor as a client component. The local Next.js testing guide notes that Vitest does not support async Server Components; cover the page’s pure/view/data seams with unit and component tests and use the established CI-only Playwright layer for full-page behavior where needed.

Use existing Tailwind tokens and utilities: `p-4`, `gap-*`, `border-*`, semantic text colors, focus-visible outlines, and responsive main/side grid classes. Avoid inline style duplication and magic numbers.

## Test Strategy

Vitest is configured for jsdom tests under `__tests__/**/*.test.{ts,tsx}`, with global 80% lines/statements/functions/branches and a stricter 90% threshold for `lib/applications/**` (`vitest.config.mts:5-33`). No threshold exclusions should be added.

| Layer             | Required coverage                                                                                                                                                                                            | Suggested location                                                          |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------- |
| Pure derivation   | Previous status before rejection; latest prior entry; repeated rejection; no prior entry fallback; equal-time deterministic order; status changed away from rejection; empty/trimmed feedback                | `__tests__/lib/applications/rejection-feedback.test.ts`                     |
| Repository        | Detail projection includes `rejection_reason`; update allow-list writes only that field; inaccessible row; provider error mapped safely; history query ordering/projection                                   | `__tests__/lib/applications/repository.test.ts`                             |
| Service/action    | Authenticated save; malformed ID; validation failure; ownership/RLS boundary; save failure with retained values; revalidation; never clear on status changes                                                 | New rejection action/service tests beside existing application action tests |
| Component         | Rejected editor visible; non-rejected editor hidden; saved reason remains visible after status change; empty fallback; accessible label; disabled empty submit; pending/error/retry; full feedback preserved | New `__tests__/applications/rejection-feedback.test.tsx`                    |
| Detail regression | Section placement, conversation notes remain separate, existing load/error/not-found/session behavior unaffected                                                                                             | Extend `__tests__/applications/detail.test.tsx`                             |
| Database/E2E      | Owner isolation, reason persistence, status transition does not clear reason, prior round display, axe checks for normal/error states                                                                        | Existing Supabase SQL and CI-only Playwright conventions                    |

This matrix covers all acceptance criteria and the conditional branches needed to keep the new `lib/applications` code above 90%, while preserving the requested global 80% minimum.

## Architecture Insights

The recommended flow is:

```text
Server detail page
  ├─ application reader (includes rejection_reason)
  └─ status-history reader
       ↓ focused view model + pure prior-round derivation
Client RejectionFeedbackCard
  └─ Server Action / injected service
       └─ validation + narrow rejection writer
            └─ session-bound Supabase client + RLS
```

SOLID alignment:

- SRP: keep derivation, validation, persistence, action orchestration, and rendering separate.
- ISP: add focused rejection and status-history ports instead of widening general application interfaces.
- DIP: inject session, writer, logger, revalidation, and clock where orchestration needs them.
- OCP: use status-display maps and pure view-model helpers so future feedback metadata can extend without changing unrelated components.
- Testability: use pure helpers and fake ports; avoid hidden globals and client-side Supabase access.

Do not fold rejection feedback into `JobDetailsCard` or `ConversationNotesCard`. The design and schema assign them separate responsibilities, and the separate card makes the visibility/persistence distinction explicit.

## Historical Context

- `context/archive/2026-11-26-view-application-list-and-details/research.md:35-37,70-71,214-230` deliberately deferred rejection feedback, status history, and notes to their owning stories and established the current detail projection boundary.
- `context/archive/2026-12-02-story-1-6-add-conversation-notes/research.md:33-37,90-168` established the current route-local component, narrow port, injected dependency, explicit projection, accessibility, and 80%/90% test strategy.
- `context/archive/2026-11-30-save-recruiter-contact/research.md` and its plan establish the closest focused mutation pattern: separate writer port, injectable service/action, retained failed form state, and accessible editor.
- `docs/applications.md:7-17,31-42` documents the live application layering and CI-only E2E convention.

## Code References

- `context/changes/story-1-7-record-rejection-reason-and-feedback/change.md:10-54` — story, acceptance criteria, dependency on status changes, and permanence decision.
- `supabase/docs/nextjoblog-mvp-screens.html:3093-3716` — focused Applications Feature 1 design section.
- `supabase/docs/nextjoblog-mvp-screens.html:3562-3607,4077` — rejected detail design and persistence/visibility note.
- `supabase/docs/nextjoblog-supabase-schema-en.md:98-141,155-178` — application rejection field and status-history schema.
- `lib/applications/types.ts:87-114` — current application detail model missing rejection feedback.
- `lib/applications/repository.ts:25-34,121-133,200-220` — projections and existing narrow recruiter writer pattern.
- `lib/applications/ports.ts:15-48` — focused port conventions.
- `app/(protected)/applications/[id]/page.tsx:38-81` — detail loading and composition.
- `app/(protected)/applications/[id]/_components/ConversationNotesCard.tsx:27-30,40-100` — closest multiline form and accessible section pattern.
- `app/(protected)/applications/[id]/_components/RecruiterContactCard.tsx:18-77` — closest mutation/editor pattern.
- `components/ui/SectionLabel.tsx:3-11`, `Card.tsx:3-7`, `FormField.tsx:43-94`, `Button.tsx:25-61`, `Alert.tsx:6-49` — reusable UI primitives.
- `vitest.config.mts:5-33` — test discovery and coverage thresholds.
- `node_modules/next/dist/docs/01-app/01-getting-started/02-project-structure.md:53-100,221-303` — current Next.js project structure guidance.

## Open Questions

1. F2-S1 must define and implement the status-history transition contract before Story 1.7 can reliably derive the rejected round. Decide whether the history reader returns all rows or the transition boundary returns the prior status.
2. Define behavior for repeated rejection cycles and legacy applications whose history contains only a backfilled current-status row.
3. Add a stable tie-breaker (`id`) to status-history ordering if equal `changed_at` values are possible.
4. Decide whether the design’s “Added” timestamp needs a schema field. The current schema stores only the reason text, not when it was entered; do not invent a timestamp in the UI without a reliable source.

## Follow-up Research 2026-12-06T23:00:49+01:00

This follow-up investigates each open question against the current migrations, database tests, archived decisions, and PostgreSQL/Supabase query behavior.

### 1. Status-history ownership and contract

F2-S1 is not implemented or planned in the current checkout. It is referenced only as Story 1.7’s dependency and as the owner of status editing in the design (`context/changes/story-1-7-record-rejection-reason-and-feedback/change.md:47`, `supabase/docs/nextjoblog-mvp-screens.html:4074-4085`). The current application code has no status mutation, history reader, or history UI.

The recommended boundary is an owner-scoped full-history reader owned by F2-S1:

```ts
type StatusHistoryEntry = {
  id: string;
  status: ApplicationStatus;
  changedAt: string;
};

type ApplicationStatusHistoryReader = {
  listForApplication(applicationId: string): Promise<StatusHistoryEntry[]>;
};
```

Story 1.7 should not depend only on a transient transition snapshot. A full persisted history is required after reload and when an application has moved away from `rejected`, while the reason remains retained (`supabase/docs/nextjoblog-mvp-screens.html:4077`, `supabase/docs/nextjoblog-supabase-schema-en.md:124-128`). F2-S1 may expose `previousStatus` as an optimization, but it should remain derivable from the durable history.

F2-S1 must guarantee one history row per actual status transition, no duplicate row for a same-status update, and atomic status-plus-history writes. Its transition contract should include `technical_test → rejected` and `rejected → applied → rejected` cases. The existing initial-history trigger only covers application creation (`supabase/migrations/20261119100000_application_defaults_and_history_trigger.sql:5-23`).

The existing RLS policy scopes `status_history` by `user_id` but does not independently prove that `application_id` belongs to that user (`supabase/migrations/20260902082511_create_rls_policies.sql:13-15`). F2-S1 should write history through a controlled security-definer transition function/trigger, or strengthen the insert policy with an ownership check. Story 1.7 should consume history through the session-bound server client and never accept a posted user ID.

### 2. Repeated rejection cycles and legacy data

The current schema has one `applications.rejection_reason`, not one reason per rejection event. Therefore Story 1.7 can support one retained reason per application, not an audit trail of independent reasons. Use the latest rejected transition when the application is currently rejected. If it later leaves rejected, keep displaying the saved reason and associate the derived round with the most recent rejected transition available. If product requirements later need separate feedback for each rejection cycle, add a dedicated rejection-events table rather than overloading the single field.

Legacy applications are explicitly backfilled with their current status at `created_at`; their original first status is not recoverable (`supabase/migrations/20261119110000_backfill_initial_status_history.sql:1-9`, `supabase/tests/database/applications_backfill.test.sql:8-36`). A history containing only a synthetic `Rejected` row must therefore return `null` for the previous round. Do not fabricate `Applied`. The UI should omit the derived chip or show a neutral `Round unavailable` state. `Applied` is valid only when an actual preceding `Applied` row exists.

Pure derivation should:

1. Normalize/sort history defensively.
2. Select the latest `rejected` transition.
3. Return the immediately preceding row’s status.
4. Return `null` if there is no preceding row.

If F2-S1 ever permits duplicate consecutive `rejected` rows, the helper should skip consecutive rejected entries and find the nearest earlier non-rejected status; better, prevent those duplicates at the transition boundary.

### 3. Deterministic ordering

`changed_at` alone is not a total order. PostgreSQL does not guarantee row order for equal sort values, and `now()` is stable within a transaction, so multiple transitions can share a timestamp. The existing conversation-note repository already establishes the project convention of timestamp plus ID ordering (`lib/applications/repository.ts:151-160`).

Minimum query contract:

```ts
.order("changed_at", { ascending: true })
.order("id", { ascending: true })
```

and the equivalent database index:

```sql
create index status_history_application_order_idx
on public.status_history (application_id, changed_at, id);
```

The current index is only `(application_id, changed_at)` (`supabase/migrations/20260902082510_create_tables.sql:69`). UUID `id` ordering is deterministic but not chronological; a future F2-S1 migration should prefer a monotonic transition sequence if exact insertion order matters. Until then, `(changed_at, id)` is the minimum reproducible order and must be used both in the repository and pure helper.

The pure helper should be tested with unsorted input, equal timestamps, latest rejection selection, `technical_test → rejected`, `rejected → applied → rejected`, no preceding row, legacy synthetic-only rejection, duplicate rejected rows, and no rejected transition.

### 4. “Added” timestamp semantics

The design’s `Added 16 Nov 2026` is not representable accurately with existing fields (`supabase/docs/nextjoblog-mvp-screens.html:3589-3601`). `applications.created_at` is the application creation time, `updated_at` has no update trigger and may change for unrelated edits, and `status_history.changed_at` is a status-transition time. None is feedback-entry time.

Recommended additive schema change:

```sql
alter table public.applications
  add column rejection_reason_added_at timestamptz;
```

Set it only when non-empty feedback is first saved. Preserve it when feedback is edited, and never clear it when status changes. Existing rows remain `NULL`; backfilling from application creation or rejection time would be misleading. Empty feedback on an application with no saved reason leaves both fields null. The normal editor should not offer a delete operation for an already-saved reason, preserving the story’s permanence rule.

The detail projection/type/repository tests must include the new nullable field. The service should inject a clock so the first-save timestamp is deterministic in unit tests. Render localized “Added” metadata only when the timestamp is non-null; otherwise omit it rather than displaying an inferred date. Copy that the reason is retained after status changes can remain visible independently of the timestamp.

The migration must be copied byte-for-byte to `supabase-test/supabase/migrations` and documented in the English schema, following `supabase/migrations/README.md:1-11`. Database tests should cover first save sets the timestamp, edit preserves it, empty initial feedback leaves it null, status changes preserve both fields, and legacy rows remain valid with null.

### Resolved implementation decisions

- F2-S1 owns status transition persistence and an owner-scoped chronological history reader.
- Story 1.7 owns pure previous-round derivation and presentation.
- The previous round is the row immediately before the latest relevant rejected transition; unknown legacy history is represented as `null`, never guessed as Applied.
- Use `(changed_at, id)` ordering now; add a monotonic sequence later if exact insertion ordering becomes a product requirement.
- Add `rejection_reason_added_at` if the design’s Added metadata is required. Do not substitute `created_at`, `updated_at`, or `status_history.changed_at`.
- A single `rejection_reason` supports one retained application-level reason. Per-cycle feedback requires a future rejection-events model.

## Open Questions After Follow-up

1. Confirm with the product owner whether Story 1.7 should include the additive `rejection_reason_added_at` migration, or defer the design’s Added metadata until a later refinement.
2. Confirm whether the product wants one application-level retained reason or a separate reason for each repeated rejection cycle. The current story/schema support only the former.
3. F2-S1 still needs to choose between `(changed_at, id)` ordering and a monotonic transition sequence, and must enforce atomic status/history writes before Story 1.7 implementation.
