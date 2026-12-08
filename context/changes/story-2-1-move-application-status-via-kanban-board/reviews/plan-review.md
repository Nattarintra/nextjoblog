<!-- PLAN-REVIEW-REPORT -->

# Plan Review: Move application status via Kanban board

**Plan**: `context/changes/story-2-1-move-application-status-via-kanban-board/plan.md`  
**Mode**: Deep  
**Date**: 2026-12-08  
**Final verdict**: SOUND — review findings resolved and plan is ready for implementation

## Verdicts

| Dimension | Verdict |
|---|---|
| End-State Alignment | PASS |
| Lean Execution | PASS |
| Architectural Fitness | PASS |
| Blind Spots | PASS |
| Plan Completeness | PASS |

## Grounding

- Planned source paths and existing application/database symbols are present in the repository.
- The plan and brief agree on all 11 canonical statuses, monotonic `transition_order`, same-status no-op behavior, and menu-first interaction.
- Research now has a `Resolved Questions` section with no remaining planning questions.
- Migration, RLS, and stale-write contracts are explicit and grounded in the current schema/policy shape.
- The `## Progress` section is structurally valid and matches the four implementation phases.

## Findings and Triage

### F1 — Design mockup and domain status count required an explicit choice

**Severity**: WARNING  
**Resolution**: Fixed in plan and research

The design shows seven visual columns while the domain defines eleven statuses. The plan now explicitly exposes all eleven in canonical order and uses local horizontal scrolling, preventing hidden or unrepresentable destinations.

### F5 — Transition-order migration semantics were underspecified

**Severity**: WARNING  
**Resolution**: Fixed

The plan now specifies a bigint sequence-backed field, deterministic legacy backfill, sequence handoff, non-null default for new rows, and the `(application_id, transition_order)` index. Legacy rows are stable for storage but not treated as proof of a prior round.

### F6 — History RLS needed explicit policy replacement

**Severity**: WARNING  
**Resolution**: Fixed

The plan now drops/replaces the existing `FOR ALL` policy with `SELECT`-only ownership and revokes direct client DML privileges, with SQL coverage for insert, update, and delete denial.

### F7 — Stale-write semantics needed a request contract

**Severity**: WARNING  
**Resolution**: Fixed

The writer and action now require `expectedStatus` and condition the update on both application ID and the rendered current status. Stale requests return a safe failure; same-status requests remain idempotent no-ops.

### F2 — Equal-timestamp history needed a semantic ordering contract

**Severity**: WARNING  
**Resolution**: Fixed in plan and research

Timestamp ordering alone cannot reliably represent transition order. The plan now requires database-generated monotonic `transition_order`, mirrored migrations, repository ordering, and a typed downstream reader contract. Legacy rows without a trustworthy predecessor remain unknown rather than being inferred.

### F3 — Same-status behavior needed an idempotency decision

**Severity**: WARNING  
**Resolution**: Fixed in plan and research

The database trigger and mutation flow now define same-status moves as successful no-ops with no history row. Tests cover this invariant and the UI is not allowed to present it as a real transition.

### F4 — Drag/drop alone would leave an accessibility gap

**Severity**: WARNING  
**Resolution**: Fixed in plan and research

The accessible status menu is the canonical mutation control; drag/drop is explicitly progressive enhancement using the same action boundary. This gives keyboard and assistive-technology users a complete path.

## Implementation Gate

Begin with Phase 1. Do not start Story 1.7’s history-dependent implementation until this change has delivered the `StatusHistoryReader.list` contract, monotonic ordering, and the approved real-transition E2E fixture boundary.
