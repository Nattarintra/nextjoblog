<!-- PLAN-REVIEW-REPORT -->

# Plan Review: Record Rejection Reason and Feedback

**Plan**: `context/changes/story-1-7-record-rejection-reason-and-feedback/plan.md`  
**Mode**: Deep  
**Date**: 2026-12-08
**Final verdict**: SOUND — all findings triaged

## Verdicts

| Dimension | Verdict |
|---|---|
| End-State Alignment | PASS |
| Lean Execution | PASS |
| Architectural Fitness | PASS |
| Blind Spots | PASS |
| Plan Completeness | PASS |

## Grounding

- 9/9 concrete paths verified.
- Key symbols verified: `ApplicationDetail`, `DETAIL_COLUMNS`, and `createApplicationDetailReader`.
- Brief, research, change, and plan are synchronized.
- Research follow-up questions are explicitly resolved; no planning questions remain beyond the F2-S1 implementation gate.
- Progress section is structurally valid.

## Findings and Triage

### F1 — F2-S1 dependency had no executable contract

**Severity**: CRITICAL  
**Resolution**: Fixed

The plan now defines the required owner-scoped `StatusHistoryReader`, its entry shape, ordering contract, fixture boundary, and implementation gate. It explicitly blocks prior-round acceptance checks until F2-S1 supplies the reader and transition fixture boundary.

### F2 — First-save timestamp semantics were not race-safe

**Severity**: WARNING  
**Resolution**: Fixed by scope reduction

The optional `rejection_reason_added_at` field was removed from the plan, brief, migration scope, UI, tests, and success criteria. Story 1.7 now uses only the existing `rejection_reason` field.

### F3 — Migration paths and schema references were underspecified

**Severity**: WARNING  
**Resolution**: Fixed

Timestamp migration placeholders were removed, and schema references now use the actual path `supabase/docs/nextjoblog-supabase-schema-en.md`.

### F4 — Database and E2E verification was underspecified

**Severity**: WARNING  
**Resolution**: Fixed

The plan now names the exact SQL and E2E files and commands: `supabase test db`, `npm run test:run -- --coverage`, `npm run typecheck`, `npm run lint`, and CI `npm run test:e2e` with axe checks.

### F5 — Timestamp support expanded the story beyond its core acceptance criteria

**Severity**: WARNING  
**Resolution**: Fixed

The timestamp was explicitly deferred. The plan brief was synchronized, and the history contract was updated to use F2-S1’s monotonic `transition_order` rather than `(changed_at, id)`.

## Final Contract Notes

- F2-S1 owns status transition writes and the complete owner-scoped history reader.
- Story 1.7 owns rejection feedback persistence and pure prior-round derivation.
- Rejection feedback is saved only through a single update filtered by application ID and `status = rejected`.
- No timestamp is added to Story 1.7.
- F2-S1’s `transition_order` is the canonical history ordering field.

## Implementation Gate

Story 1.7 may begin after F2-S1 provides the status-history reader and approved transition/E2E fixture boundary.
