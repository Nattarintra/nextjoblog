# Record Rejection Reason and Feedback Implementation Plan

## Overview

Implement Story 1.7 as a focused application-detail vertical slice. Users can save one retained rejection reason, see it separately from conversation notes, and see the previous status round derived from durable status history.

## Current State Analysis

The schema already has nullable `applications.rejection_reason`, and explicitly requires that it survive status changes. The application detail projection, types, ports, actions, and UI do not expose or write it. The detail page currently loads application, conversation notes, and timezone in parallel and composes `JobDetailsCard` before `ConversationNotesCard`.

The existing architecture provides the required patterns: explicit Supabase projections and narrow writers in `lib/applications/repository.ts`, injected service/action dependencies for validation and retained failed values, and shared `SectionLabel`, `Card`, `Button`, `FormField`, and `Alert` primitives. F2-S1 owns status transition persistence; this story consumes its full owner-scoped history reader and owns only pure prior-round derivation. The current checkout does not yet provide that reader, so the F2-S1 contract is an explicit prerequisite for the derived-round portion of this story.

## Desired End State

The detail page renders a dedicated `Reason / Feedback` section between job details and conversation notes. It shows saved feedback in full, the derived `Did not pass: <round>` label when a prior round is known, and `No feedback received` when empty. The section remains visible after the application leaves `rejected`, while Add/Edit and save operations are available only for a currently rejected application.

Verification consists of focused unit/component/repository/action tests, database/RLS checks, CI-only E2E coverage, and the existing 80% global / 90% `lib/applications/**` thresholds without exclusions.

### Key Discoveries:

- The design places the rejected feedback card between job details and conversation notes and requires retained feedback: `supabase/docs/nextjoblog-mvp-screens.html:3589-3607,4077`.
- The canonical schema is `supabase/docs/nextjoblog-supabase-schema-en.md`.
- `applications.rejection_reason` already exists and must not be cleared: `supabase/docs/nextjoblog-supabase-schema-en.md:121-135`.
- Detail composition and parallel loading are in `app/(protected)/applications/[id]/page.tsx:38-81`.
- Narrow mutation boundaries and explicit projections are established by `lib/applications/ports.ts:15-48` and `lib/applications/repository.ts:25-34,121-220`.
- The project requires 80% global coverage and 90% for `lib/applications/**`: `vitest.config.mts:13-33`.

## What We're NOT Doing

- Implementing F2-S1 status changes, status-history writes, or the Kanban workflow.
- Creating dashboard rejection analytics.
- Creating a per-rejection-cycle feedback/audit table; this story supports one retained application-level reason.
- Clearing, deleting, or replacing saved feedback when status changes.
- Refactoring unrelated application-detail cards or changing the existing page-level load/error contract.

### Dependency gate: F2-S1 status-history contract

Before Phase 2 detail-page integration begins, F2-S1 must expose an owner-scoped reader with this stable shape:

```text
StatusHistoryReader.list(applicationId): Promise<StatusHistoryEntry[]>
StatusHistoryEntry = { id: string; status: ApplicationStatus; changedAt: string; transitionOrder: number }
```

The reader returns the complete history for the application, ordered ascending by the F2-S1 database-generated `transitionOrder`, and relies on the session-bound Supabase client/RLS for ownership. F2-S1 remains responsible for writing transition rows and providing the approved transition/E2E fixture boundary. If the reader or fixture boundary is not available, Phase 2.3 and the prior-round acceptance/E2E checks remain blocked; this story must not infer a round from the current status or `created_at`.

## Implementation Approach

Use a three-phase vertical slice. First establish the data contracts, focused ports, repository operations, and pure history derivation. Then wire a server-validated save action and route-local card using existing UI patterns. Finally add layered regression coverage and database/E2E verification.

## Critical Implementation Details

### User experience spec

The card is a labelled section with the shared danger-accented surface, a read-only prior-round chip, full feedback text, and persistence copy. The editor is not rendered when the current status is not `rejected`; saved feedback remains readable after a status change. Unknown legacy history must omit the round rather than display an inferred status.

### State sequencing

The save path must validate the current rejected-status invariant server-side, not rely on the client’s conditional rendering. The repository writer performs one status-qualified update—filtering by both `id` and `status = rejected`, updating only `rejection_reason`, and returning the selected row. A zero-row result is the stale/non-owned failure; no check-then-update sequence is permitted.

## Phase 1: Data Contract and Domain Boundaries

### Overview

Define the typed read/write/history contracts needed by the detail page and mutation flow, while preserving the existing ownership and mass-assignment boundaries.

### Changes Required:

#### 1. Application and status-history domain types

**Files**: `lib/applications/types.ts`, `lib/applications/ports.ts`, `lib/applications/rejection-feedback.ts` (new), `lib/applications/status-history.ts` (new or equivalent focused module)

**Intent**: Extend `ApplicationDetail` with the nullable `rejection_reason` field; define focused writer and history-reader capabilities; and isolate normalization, deterministic ordering, previous-round derivation, and display view-model logic from persistence and rendering.

**Contract**: History entries contain `id`, `status`, `changedAt`, and `transitionOrder`. Derivation selects the latest relevant `rejected` entry in `transitionOrder`, returns the nearest prior non-rejected status when available, and returns `null` for missing/legacy prior history. Repeated consecutive rejected rows must not invent a round.

#### 2. Repository projections, history reader, and narrow writer

**File**: `lib/applications/repository.ts`

**Intent**: Include `rejection_reason` in the explicit detail projection, add the owner-scoped `StatusHistoryReader` described in the F2-S1 contract ordered by `transition_order`, and add a rejection-feedback writer that updates only `rejection_reason`.

**Contract**: The writer performs one update filtered by `id` and `status = rejected`, updates only `rejection_reason`, and returns no row when the application is inaccessible or no longer rejected. Provider failures remain mapped to `ApplicationRepositoryError`; user IDs come from the session-bound client/RLS rather than form input.

### Success Criteria:

#### Automated Verification:

- Repository tests verify explicit rejection projections, narrow update fields, inaccessible rows, safe provider errors, and history ordering.
- Pure derivation tests cover unsorted/equal-time history, latest and repeated rejection cycles, missing prior status, legacy synthetic-only history, and no rejected transition.
- Type checking and linting pass with the new contracts.

#### Manual Verification:

- Review the repository projection and writer to confirm existing rejection data is preserved.

## Phase 2: Server Mutation and Detail UI

### Overview

Wire authenticated saving and render the design-aligned rejection feedback card without widening unrelated components or moving Supabase access into the browser.

### Changes Required:

#### 1. Validation, service, action, and production wiring

**Files**: `lib/applications/validation.ts` or focused rejection validation module, `lib/applications/save-rejection-feedback.ts` (new), `lib/applications/save-rejection-feedback-action.ts` (new), `app/actions/applications.ts`

**Intent**: Add a testable service/action flow modeled on recruiter contact and conversation notes: parse form data, derive the authenticated user, validate trimmed feedback, retain failed values, log safe errors, revalidate the detail route, and keep the writer dependency injectable.

**Contract**: Empty feedback is valid and persists as the empty/no-feedback state; non-empty feedback is stored in full. Malformed IDs, failed session verification, missing ownership, provider errors, and stale non-rejected saves return a safe error state without leaking provider details. The server action never accepts a posted user ID.

#### 2. Route-local presentation

**Files**: `app/(protected)/applications/[id]/_components/RejectionFeedbackCard.tsx` (new), optional `RejectionFeedbackEditor.tsx`, `lib/applications/messages.ts`

**Intent**: Build the dedicated card between `JobDetailsCard` and `ConversationNotesCard`, reusing `SectionLabel`, `Card`, `Button`, `FormField`, `Alert`, existing control styles, and the established editor focus/pending/retry conventions.

**Contract**: Props include application ID, current status, saved reason, derived prior status, and an injected submit function. Render the read-only saved state and persistence copy after status changes; render Add/Edit and the textarea only while rejected; preserve full submitted text after errors; announce errors accessibly; disable empty submissions only when the UX contract requires a no-op.

#### 3. Detail-page composition and data loading

**File**: `app/(protected)/applications/[id]/page.tsx`

**Intent**: After the dependency gate is satisfied, load application detail, conversation notes, timezone, and the F2-S1 status-history projection in the existing parallel read block, derive the round through the pure helper, and pass the server action into the new card.

**Contract**: Keep the page as an async Server Component and composition boundary. Preserve the current generic detail-load error behavior when history loading fails; preserve not-found, malformed-ID, session, and existing card behavior. Place the new card after `JobDetailsCard` and before `ConversationNotesCard`.

### Success Criteria:

#### Automated Verification:

- Service/action tests cover authenticated save, malformed ID, empty/non-empty validation, retained failed values, stale-status rejection, safe error mapping, revalidation, and no clearing on status changes.
- Component tests cover rejected/non-rejected visibility, full feedback, empty fallback, derived chip, accessible labels, pending/error/retry, and editor state.
- Detail-page regression tests cover placement and existing load/error/not-found/session behavior.
- `npm run typecheck` and the project lint command pass.

#### Manual Verification:

- On a rejected application, save and edit full feedback; confirm the card is separate from conversation notes and shows the derived round.
- Leave feedback empty; confirm `No feedback received` is shown without a blank card state.
- Change status away from rejected; confirm saved feedback remains visible and the editor disappears.
- Test mobile and desktop layouts, keyboard focus, screen-reader labels, pending state, and retry after a failed save.

## Phase 3: Verification and Regression Coverage

### Overview

Complete database/RLS and CI-only browser coverage, then verify the complete story against the project’s quality gates.

### Changes Required:

#### 1. Database and migration tests

**File**: `supabase/tests/database/applications.test.sql`

**Intent**: Verify the existing rejection field and narrow behavior at the database boundary, including ownership isolation and persistence through status changes.

**Contract**: Tests cover feedback persistence through status changes, legacy rows, and cross-user isolation. Status-history writes remain owned by F2-S1.

#### 2. End-to-end and accessibility coverage

**Files**: `e2e/applications.spec.ts`, `e2e/helpers/supabase-admin.ts`

**Intent**: Extend established application-detail scenarios with rejection fixtures, prior-round display, persistence after status changes, owner isolation, responsive behavior, and axe checks for normal and error states.

**Contract**: E2E setup must use the existing controlled test project and the F2-S1-approved transition/fixture boundary; it must not insert fabricated history rows that bypass the transition contract.

#### 3. Quality-gate verification

**Files**: Existing test/config files only if fixture or command adjustments are required; do not lower thresholds.

**Intent**: Run the complete automated suite and confirm coverage remains at least 80% globally and 90% for `lib/applications/**`, with no unrelated regressions.

**Contract**: Record failing boundary behavior as implementation fixes, not coverage exclusions or broad mock relaxations.

### Success Criteria:

#### Automated Verification:

- `npm run test:run -- --coverage` passes with the configured 80% global and 90% `lib/applications/**` thresholds.
- `npm run typecheck` passes.
- `npm run lint` passes.
- `supabase test db` passes.
- CI runs `npm run test:e2e` with the controlled Supabase environment, and the Playwright/axe checks pass.

#### Manual Verification:

- Complete the story acceptance checklist on a real rejected application and a legacy/no-history case.
- Confirm feedback remains unchanged after a status transition away from rejected and that a stale editor cannot overwrite it.
- Confirm the new section does not alter conversation-note behavior or existing application-detail cards.

## Testing Strategy

### Unit Tests:

- Pure feedback normalization and prior-round derivation, including deterministic ties, repeated rejection, missing history, and legacy fallback.
- Validation policy: trim for emptiness while preserving the full submitted text.

### Integration Tests:

- Repository projection, history ordering, narrow update allow-list, ownership/RLS behavior, and provider error mapping.
- Service/action authentication, malformed input, stale-status guard, retained values, revalidation, and safe logging.
- Detail-page composition and regression behavior using updated repository mocks.

### Component Tests:

- Rejected editor visibility and Add/Edit behavior.
- Saved feedback, empty fallback, derived round, persistence copy, accessible form/error wiring, pending state, retry, and retained failed values.

### Manual Testing Steps:

1. Open a rejected application with `technical_test → rejected` history and confirm the derived round and full feedback display.
2. Save empty feedback, then save long/multiline feedback; confirm the fallback and exact text behavior.
3. Move the application away from rejected and confirm feedback remains while editing is unavailable.
4. Test keyboard navigation, focus-visible states, responsive layout, and error retry.
5. Test an owner-isolation case and a legacy application without a derivable prior round.

## Performance Considerations

The detail page adds one owner-scoped, bounded status-history query. Select only `id`, `status`, `changed_at`, and `transition_order`, order in the database by `transition_order`, and avoid client-side Supabase access. The existing detail page remains a single parallel read phase.

## Migration Notes

The existing `rejection_reason` column requires no migration. Do not add a timestamp or backfill existing rows. F2-S1 remains responsible for any status-history transition migration or invariant changes.

## References

- Related research: `context/changes/story-1-7-record-rejection-reason-and-feedback/research.md`
- Story and acceptance criteria: `context/changes/story-1-7-record-rejection-reason-and-feedback/change.md`
- Design contract: `supabase/docs/nextjoblog-mvp-screens.html:3093-3716`
- Canonical schema: `supabase/docs/nextjoblog-supabase-schema-en.md:121-178`
- Detail composition: `app/(protected)/applications/[id]/page.tsx:38-81`
- Closest UI mutation pattern: `app/(protected)/applications/[id]/_components/RecruiterContactCard.tsx:18-77`
- Test thresholds: `vitest.config.mts:13-33`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles.

### Phase 1: Data Contract and Domain Boundaries

#### Automated

- [ ] 1.1 Repository projection, writer, and history-reader tests pass.
- [ ] 1.2 Pure prior-round derivation and feedback-validation tests pass.
- [ ] 1.3 Type checking and linting pass.

#### Manual

- [ ] 1.4 Repository review confirms existing rejection data is preserved.

### Phase 2: Server Mutation and Detail UI

#### Automated

- [ ] 2.1 Service/action tests pass for validation, authentication, stale status, errors, retained values, and revalidation.
- [ ] 2.2 Rejection feedback component tests pass for visibility, content, accessibility, pending, and retry states.
- [ ] 2.3 Detail-page regression tests pass.
- [ ] 2.4 Type checking and linting pass.

#### Manual

- [ ] 2.5 Rejected feedback UI works on desktop and mobile, including status-change retention and keyboard/error behavior.

### Phase 3: Verification and Regression Coverage

#### Automated

- [ ] 3.1 `supabase test db` passes for persistence, status retention, and isolation.
- [ ] 3.2 CI `npm run test:e2e` and axe checks pass for rejection feedback scenarios.
- [ ] 3.3 Full Vitest coverage passes at the configured 80% global and 90% application-domain thresholds.
- [ ] 3.4 The full typecheck/lint suite passes.

#### Manual

- [ ] 3.5 End-to-end acceptance checklist passes, including legacy history and stale-editor cases.
