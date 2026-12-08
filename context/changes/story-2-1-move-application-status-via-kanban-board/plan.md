# Move Application Status via Kanban Board Implementation Plan

## Overview

Implement F2-S1 as the status-transition foundation for the Applications feature. Add a List/Board view switch, an all-status Kanban board, a focused status mutation flow, and database-owned status history so later stories can consume reliable transition data.

## Current State Analysis

The application domain already defines 11 statuses and shared display labels. `/applications` currently loads `ApplicationSummary[]` and renders only the list. There is no status writer, transition action, board view, or history reader.

The database has `applications.status`, `status_history`, an initial-history trigger, and owner RLS. Later transitions are not recorded. The current history policy is `FOR ALL` based on the history row’s own `user_id`, so direct client inserts are not sufficiently tied to application ownership.

## Desired End State

The Applications page supports `?view=list` and `?view=board`, defaulting to the current list. Board columns use all 11 canonical statuses in domain order, scroll horizontally, and show company, title, location, and status affordances. A keyboard-accessible target-status menu is the canonical interaction; drag-and-drop enhances pointer use without being required.

Every real status transition updates `applications.status` and inserts exactly one `status_history` row atomically. Same-status updates create no history row. History is owner-scoped, insert-only from clients, and readable through a typed reader ordered by a database-generated monotonic `transition_order`.

### Key Discoveries

- Status values and labels already exist in `lib/applications/types.ts:1-14` and `lib/applications/status.ts:3-18`.
- Existing summaries already contain board-card data in `lib/applications/types.ts:103-114`.
- The current Applications page is list-only in `app/(protected)/applications/page.tsx:27-69`.
- Initial history is database-owned by `20261119100000_application_defaults_and_history_trigger.sql:5-23`; later updates are not covered.
- The design explicitly allows skipped statuses and requires a menu alternative to drag (`supabase/docs/nextjoblog-mvp-screens.html:3718-3799`).
- The database test and E2E commands are `supabase test db` and `npm run test:e2e` (`docs/applications.md:31-35`).

## What We're NOT Doing

- Rejection feedback UI or dashboard rejection analytics.
- Editing status from the application form.
- Status-specific reminders, notifications, or automation.
- Editing or deleting status-history rows.
- Hiding canonical statuses or introducing a second status taxonomy.

## Implementation Approach

Use four phases: establish the database and reader contract; add a focused validated mutation flow; build the board and view switch; then verify the complete transition lifecycle through SQL, unit/component, regression, and CI-only E2E tests.

### Critical Implementation Details

The history trigger is the transaction boundary: application status mutation must not manually insert history from the Server Action. Add a database-generated monotonic `transition_order` so equal `changed_at` values remain semantically ordered. Legacy rows with no reliable predecessor must produce an unknown prior round rather than an inferred one.

## Phase 1: Persistence and History Contract

### Overview

Make status transitions durable and safe at the database boundary, then expose focused typed ports for mutation and complete history reads.

### Changes Required:

#### 1. Schema, trigger, and mirrored migration

**Files**: `supabase/migrations/20261206230000_add_status_transition_history.sql`, `supabase-test/supabase/migrations/20261206230000_add_status_transition_history.sql`, `supabase/docs/nextjoblog-supabase-schema-en.md`

**Intent**: Add the monotonic history ordering field, record later status changes through a database-owned update trigger, and document the transition/history invariants. Keep production and test migrations byte-equivalent.

**Contract**: Add a bigint `transition_order` backed by a dedicated sequence. Backfill existing rows deterministically by `(application_id, changed_at, id)` only to provide stable legacy ordering, then set the sequence above the backfill maximum and enforce a non-null `nextval` default for new rows. Legacy rows remain explicitly non-semantic for prior-round derivation. Add an index on `(application_id, transition_order)`. The update trigger inserts one row only when `OLD.status IS DISTINCT FROM NEW.status`; it copies `application_id` and `user_id` from the application row, uses the new status, and preserves the initial insert trigger’s exactly-once behavior. Same-status updates write no row. Existing history and rejection data are preserved.

#### 2. History RLS hardening and database tests

**Files**: `supabase/migrations/20261206230000_add_status_transition_history.sql`, `supabase-test/supabase/migrations/20261206230000_add_status_transition_history.sql`, `supabase/tests/database/applications.test.sql`, `supabase/tests/database/applications_backfill.test.sql`

**Intent**: Keep owner reads, prevent client-owned history writes, and prove atomic transition behavior and legacy handling at the database boundary.

**Contract**: Replace the existing permissive `status_history_owner` `FOR ALL` policy with an owner-scoped `SELECT` policy only, and revoke authenticated/anonymous `INSERT`, `UPDATE`, and `DELETE` table privileges. The security-definer trigger remains able to write. Authenticated users can read only their own history. Tests cover one row per real transition, no row for same status, owner isolation, forged-row rejection, direct update/delete denial, initial trigger preservation, and mirrored migrations.

#### 3. Domain ports and repository readers/writer

**Files**: `lib/applications/types.ts`, `lib/applications/ports.ts`, `lib/applications/repository.ts`, `lib/applications/status-history.ts` (new)

**Intent**: Add focused status-transition and history-reader capabilities without widening unrelated application ports. Map database rows to stable domain values for downstream consumers such as Story 1.7.

**Contract**:

```text
StatusTransitionWriter.updateStatus(applicationId, expectedStatus, targetStatus):
  Promise<{ status: ApplicationStatus } | null>

StatusHistoryReader.list(applicationId): Promise<StatusHistoryEntry[]>

StatusHistoryEntry = {
  id: string
  status: ApplicationStatus
  changedAt: string
  transitionOrder: number
}
```

The writer updates only the owner-visible application row, filters by both `id` and `status = expectedStatus`, and returns `null` for inaccessible or stale IDs. A same-status request is an idempotent no-op under the same conditional boundary. The reader selects only the history fields needed by consumers and orders ascending by `transition_order`; legacy rows have stable numeric ordering but are marked non-semantic by the derivation rules.

### Success Criteria:

#### Automated Verification:

- Mirrored migrations are byte-equivalent and apply cleanly through the existing Supabase workflow.
- SQL tests pass for atomic transitions, same-status no-op, RLS isolation, forged writes, and initial-history preservation.
- Repository tests pass for status update filtering, history projection, deterministic ordering, inaccessible rows, and provider error mapping.
- `npm run typecheck` and `npm run lint` pass.

#### Manual Verification:

- Review the migration to confirm no existing `applications.status`, `rejection_reason`, or `status_history` data is deleted or rewritten.

## Phase 2: Status Mutation Service and Server Action

### Overview

Create the testable application-layer mutation flow and expose it through the existing Server Action boundary.

### Changes Required:

#### 1. Validation and transition service

**Files**: `lib/applications/status-transition.ts` (new), `lib/applications/move-application-status.ts` (new), `lib/applications/validation.ts`, `lib/applications/messages.ts`

**Intent**: Validate UUID and canonical target status, preserve safe failure state, invoke the focused writer, log provider failures safely, and revalidate the applications and detail paths after success.

**Contract**: The service accepts `applicationId`, `expectedStatus`, authenticated session identity, and target status. It never accepts `user_id` or history fields from the form. The board posts the card’s currently rendered status as `expectedStatus`; the conditional writer rejects the request if the application changed since render. A same-status move returns a successful no-op without changing history; an inaccessible/stale target returns a safe failure.

#### 2. Production Server Action wiring

**Files**: `lib/applications/move-application-status-action.ts` (new), `app/actions/applications.ts`

**Intent**: Follow the recruiter-contact action factory pattern so authentication, malformed input, dependency injection, logging, and revalidation are independently testable.

**Contract**: The exported action reads `application_id`, `expected_status`, and target `status` from form data, calls `requireSession`, constructs the session-bound writer, and returns a typed pending/error/success state without leaking provider details. The posted expected status is validated as canonical input and is used only as the conditional-write guard.

### Success Criteria:

#### Automated Verification:

- Service tests cover valid transitions, same-status no-op, malformed IDs/statuses, session failure, inaccessible rows, stale saves, provider errors, logging, and revalidation.
- Action tests prove no posted user ID or history fields influence persistence.
- `npm run typecheck` and `npm run lint` pass.

#### Manual Verification:

- A status change from the board or a test form returns a safe pending, success, and failure state without duplicate submissions.

## Phase 3: Applications Board and View Switch

### Overview

Build the all-status board on the existing Applications route while preserving the current list and URL behavior.

### Changes Required:

#### 1. Board view model and components

**Files**: `lib/applications/kanban.ts` (new), `app/(protected)/applications/_components/ApplicationBoard.tsx` (new), `ApplicationColumn.tsx` (new), `ApplicationCard.tsx` (new), `ApplicationViewSwitch.tsx` (new)

**Intent**: Group summaries by the canonical status order, render all 11 columns, and reuse shared status labels, badges, cards, buttons, and alerts. Keep board layout horizontally scrollable and preserve card links to application detail.

**Contract**: Empty columns remain visible with a zero count. Cards show company, title, and location; fit-star UI is excluded. The board has a labelled horizontal scroll region and does not introduce a second status list.

#### 2. Accessible status menu and drag enhancement

**Files**: `app/(protected)/applications/_components/ApplicationCard.tsx`, `app/(protected)/applications/_components/ApplicationStatusMenu.tsx` (new), `components/ui/Menu.tsx` (new only if no existing primitive can support the interaction)

**Intent**: Make choosing a target status available by keyboard and assistive technology, then add pointer drag/drop as an enhancement with visible pending/error feedback.

**Contract**: The menu exposes all 11 target statuses, marks the current status, disables the current target, and submits through the injected status action. Drag/drop uses the same mutation boundary and never becomes the only interaction path. Failed moves keep the card in its original column and expose a retryable accessible error.

#### 3. Applications page composition

**Files**: `app/(protected)/applications/page.tsx`, `lib/applications/paths.ts`, `lib/applications/messages.ts`

**Intent**: Add the List/Board segmented control and select the view from `?view=list|board`, defaulting to list so existing links and tests remain stable.

**Contract**: The page preserves session, load-error, empty-state, capped-list, and add-application behavior. Board and list use the same owner-scoped summary query; changing view does not mutate data.

### Success Criteria:

#### Automated Verification:

- Kanban unit tests cover canonical order, all 11 columns, empty columns, grouping, and card data.
- Component tests cover view switching, menu keyboard behavior, pending/error/retry states, and no card loss after failed moves.
- Existing application list/detail tests remain green.
- `npm run typecheck` and `npm run lint` pass.

#### Manual Verification:

- On desktop and mobile, all 11 columns are reachable by horizontal scrolling without page-level overflow.
- Keyboard users can move a card through the status menu without drag/drop.
- Pointer users can drag a card and receive clear pending/success/failure feedback.

## Phase 4: Full Regression and Downstream Contract Verification

### Overview

Verify the complete workflow in SQL, Vitest, and CI-only Playwright, including the history reader contract needed by Story 1.7.

### Changes Required:

#### 1. Application and domain tests

**Files**: `__tests__/lib/applications/status-transition.test.ts`, `__tests__/lib/applications/kanban.test.ts`, `__tests__/lib/applications/repository.test.ts`, `__tests__/applications/list.test.tsx`, new board tests, `__tests__/actions/applications.test.ts`

**Intent**: Cover pure grouping, action/service validation, repository behavior, page regression, and accessible board interaction without lowering thresholds.

**Contract**: Tests explicitly cover repeated transitions, rejection transitions, backward transitions, skipped statuses, same-status no-op, malformed input, owner isolation, and failed mutation recovery.

#### 2. E2E fixtures and scenarios

**Files**: `e2e/helpers/supabase-admin.ts`, `e2e/applications.spec.ts`

**Intent**: Extend controlled fixtures through the real transition boundary and verify board movement and durable history from the user’s perspective.

**Contract**: E2E never fabricates `status_history` rows. It creates an application, moves it through the board/action path, reloads, verifies the destination column, and checks owner isolation, responsive behavior, and axe compliance.

#### 3. Quality gates and downstream handoff

**Files**: Existing CI/config files only if fixture wiring requires it; no threshold exclusions.

**Intent**: Run all project quality gates and document the reader contract for Story 1.7.

**Contract**: `supabase test db`, `npm run test:run -- --coverage`, `npm run typecheck`, `npm run lint`, and CI-only `npm run test:e2e` pass. The final handoff identifies `StatusHistoryReader.list` and `StatusHistoryEntry.transitionOrder` as the supported downstream boundary.

### Success Criteria:

#### Automated Verification:

- `supabase test db` passes, including migration mirror verification.
- Vitest coverage passes the configured 80% global and 90% `lib/applications/**` thresholds.
- Typecheck and lint pass.
- CI-only Playwright and axe checks pass for list/board switching, all-status movement, failure recovery, responsive layout, and owner isolation.

#### Manual Verification:

- Complete the board acceptance checklist with a real application, including a rejected transition and a same-status no-op.
- Confirm the history reader returns complete, canonical order and that Story 1.7 can derive the prior round without guessing.

## Testing Strategy

### Unit Tests:

- Canonical status ordering and grouping into all 11 columns.
- Transition input validation and safe result states.
- History row mapping and monotonic ordering.

### Integration Tests:

- Database trigger, RLS, and owner isolation.
- Repository status writer and history reader.
- Server Action authentication, revalidation, and failure mapping.

### Component Tests:

- List/Board view switch.
- Empty columns, card content, menu semantics, keyboard interaction, pending state, retry, and drag enhancement.

### Manual Testing Steps:

1. Open `/applications`, switch between List and Board, and confirm the list remains unchanged.
2. Move an application to every relevant status through the menu; confirm skipped statuses work.
3. Move a card with drag/drop, then repeat through keyboard menu interaction.
4. Repeat a move to the current status and confirm no duplicate history event is created.
5. Test a failed/stale save and confirm the card remains in its source column with retry feedback.
6. Confirm a second user cannot see, move, or read another user’s application/history.

## Performance Considerations

The board reuses the existing capped summary query and groups in memory. Horizontal scrolling is local to the board, not the page. History reads select only transition fields and use the transition-order index.

## Migration Notes

Add a forward-only migration copied byte-for-byte to `supabase-test`. Preserve all existing status/history/rejection data. Any rollback must be a new forward migration that disables the transition behavior without deleting history or ordering metadata.

## References

- Research: `context/changes/story-2-1-move-application-status-via-kanban-board/research.md`
- Brief: `context/changes/story-2-1-move-application-status-via-kanban-board/plan-brief.md`
- Story 1.7 consumer contract: `context/changes/story-1-7-record-rejection-reason-and-feedback/plan.md:36-45`
- Kanban design: `supabase/docs/nextjoblog-mvp-screens.html:3718-3799`
- Status model: `lib/applications/types.ts:1-14`, `lib/applications/status.ts:3-18`
- Current Applications page: `app/(protected)/applications/page.tsx:27-69`
- Database workflow: `.github/workflows/playwright.yml:81-95`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles.

### Phase 1: Persistence and History Contract

#### Automated

- [x] 1.1 Mirrored migrations are byte-equivalent and apply cleanly.
- [x] 1.2 SQL tests pass for transitions, no-op behavior, RLS, forged writes, and initial history.
- [x] 1.3 Repository tests pass for status writer and history reader behavior.
- [x] 1.4 Typecheck and lint pass.

#### Manual

- [x] 1.5 Migration review confirms existing status, rejection, and history data is preserved.

### Phase 2: Status Mutation Service and Server Action

#### Automated

- [x] 2.1 Service tests pass for validation, no-op, stale status, errors, logging, and revalidation.
- [x] 2.2 Action tests pass for authentication, malformed input, and posted-field isolation.
- [x] 2.3 Typecheck and lint pass.

#### Manual

- [ ] 2.4 Mutation states provide clear pending, success, failure, and retry behavior.

### Phase 3: Applications Board and View Switch

#### Automated

- [x] 3.1 Kanban grouping tests pass for all 11 statuses and empty columns.
- [x] 3.2 Board component tests pass for switching, menu interaction, pending/error/retry, and drag enhancement.
- [x] 3.3 Existing application regression tests, typecheck, and lint pass.

#### Manual

- [x] 3.4 Board works on desktop/mobile with keyboard access and local horizontal scrolling.

### Phase 4: Full Regression and Downstream Contract Verification

#### Automated

- [ ] 4.1 Database tests and migration mirror verification pass.
- [ ] 4.2 Vitest coverage passes configured global and application-domain thresholds.
- [ ] 4.3 CI-only Playwright and axe checks pass for board movement and isolation.
- [ ] 4.4 Final typecheck and lint pass.

#### Manual

- [ ] 4.5 Acceptance checklist and Story 1.7 history-reader handoff pass.
