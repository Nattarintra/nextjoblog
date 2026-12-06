# Record Rejection Reason and Feedback — Plan Brief

> Full plan: `context/changes/story-1-7-record-rejection-reason-and-feedback/plan.md`
> Research: `context/changes/story-1-7-record-rejection-reason-and-feedback/research.md`

## What & Why

Story 1.7 adds a durable rejection-feedback experience to the application detail page. Job seekers can record the company’s reason, see which application round preceded the rejection, and keep the feedback for later analysis even if the application status changes.

## Starting Point

The database already stores `applications.rejection_reason`, but the application detail model, repository, actions, and UI omit it. Status history exists as a schema concept, but the current application code has no history reader; F2-S1 must supply that persisted transition contract.

## Desired End State

A dedicated `Reason / Feedback` card appears between job details and conversation notes. It shows the full saved feedback, a derived prior-round label when history supports it, and an empty-state message when no feedback was received. Editing is available only while the application is currently rejected.

## Key Decisions Made

| Decision | Choice | Why (1 sentence) | Source |
| --- | --- | --- | --- |
| History ownership | F2-S1 provides full persisted history; Story 1.7 derives the prior round | Keeps status transitions and feedback concerns separate while remaining reload-safe. | Research / Plan |
| History ordering | F2-S1 monotonic `transition_order` | Preserves semantic transition order when timestamps tie. | Research / Plan |
| Repeated/legacy history | Latest rejection; unknown prior round stays unknown | Prevents incorrect guesses for repeated cycles and synthetic legacy rows. | Research / Plan |
| Stale saves | Server rejects writes after status leaves `rejected` | UI hiding is not a security or consistency boundary. | Plan |
| History failures | Use the existing page-level detail error contract | The detail view treats required parallel reads as one load boundary. | Plan |
| Quality bar | Layered tests with 80% global / 90% application-domain coverage | Matches the repository’s configured thresholds and acceptance surface. | Research |

## Scope

**In scope:**

- Application detail projection, focused repository ports, status-history reader, and pure prior-round derivation.
- Authenticated validated save action with ownership and current-status protection.
- Reusable, accessible route-local feedback card/editor.
- Unit, component, repository, action, database/RLS, and CI-only E2E/axe coverage.

**Out of scope:**

- F2-S1 status transitions and history writes.
- Dashboard analytics.
- Per-cycle rejection-event history.
- Unrelated application-detail refactors.

## Architecture / Approach

The server detail page reads the application and owner-scoped status history in parallel, passes a pure derived view model to a route-local client card, and injects a server action for writes. The repository exposes only focused capabilities: detail read, history read, and rejection write. The writer uses a narrow allow-list and enforces the current rejected status.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. Data contract and domain boundaries | Typed ports, history derivation, projections, writer | F2-S1 history contract must be available |
| 2. Server mutation and detail UI | Secure save flow and design-aligned feedback card | Stale rejected forms must not write after status changes |
| 3. Verification and regression coverage | Database/RLS, E2E/axe, coverage and quality gates | Test fixtures must use the approved status-transition boundary |

**Prerequisites:** F2-S1 must expose durable owner-scoped status history and a supported fixture/transition boundary; existing Supabase test environments must be available for database/E2E checks.

**Estimated effort:** ~3 implementation sessions across 3 phases, with Phase 1 depending on the F2-S1 contract.

## Open Risks & Assumptions

- A single `rejection_reason` remains the product model; separate feedback per rejection cycle would require a new table/story.
- History failure continues to use the current page-level error boundary until status history receives a dedicated UX.

## Success Criteria (Summary)

- Job seekers can save and edit full rejection feedback while rejected, with accessible validation/error/retry behavior.
- Feedback and the derived prior round render correctly and remain retained after status changes.
- Automated coverage and migration/RLS/E2E checks pass without lowering configured thresholds.
