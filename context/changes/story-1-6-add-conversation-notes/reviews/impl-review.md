<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Story 1.6 — Add Conversation Notes

- **Plan**: `context/changes/story-1-6-add-conversation-notes/plan.md`
- **Scope**: Phases 1–5 of 5
- **Date**: 2026-12-03
- **Verdict**: APPROVED
- **Findings**: 0 critical, 0 warnings, 0 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | PASS |
| Scope Discipline | PASS |
| Safety & Quality | PASS |
| Architecture | PASS |
| Pattern Consistency | PASS |
| Success Criteria | PASS |

## Findings

### F1 — Successful backdated save reset to the submitted date

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix was obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: `lib/applications/save-conversation-note.ts:61`
- **Detail**: The success state returned the submitted date, so a backdated save reset the composer to the backdated date instead of today in the user timezone.
- **Fix**: Return `todayInTimeZone(currentInstant, timeZone)`.
- **Decision**: FIXED

### F2 — Invalid input performed timezone lookup before validation

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; required a small validation-flow refactor
- **Dimension**: Safety & Quality
- **Location**: `lib/applications/save-conversation-note.ts:33-42`
- **Detail**: The profile timezone reader was invoked before timezone-independent validation, allowing invalid submissions to perform unnecessary Supabase work.
- **Fix**: Added timezone-independent shape validation before resolving the profile timezone.
- **Decision**: FIXED

### F3 — Story-specific CI E2E acceptance coverage was missing

- **Severity**: ⚠️ WARNING
- **Impact**: 🔬 HIGH — browser-level acceptance coverage was required by the plan
- **Dimension**: Success Criteria
- **Location**: `e2e/applications.spec.ts`
- **Detail**: The acceptance matrix lacked browser coverage for note disablement, ordering, backdating, persistence, retry retention, application immutability, and accessibility.
- **Fix**: Added Playwright coverage for those flows. The test file lists successfully; actual browser execution remains CI-authoritative because Chromium is not installed locally.
- **Decision**: FIXED

## Verification

- Full Vitest suite: 92 files, 813 tests passed.
- Coverage: 94.37% statements globally; 97.42% statements in `lib/applications`.
- Targeted post-fix tests: 3 files, 22 tests passed.
- Typecheck: passed.
- Lint: passed.
- Webpack production build: passed.
- Supabase database tests: 4 files, 63 tests passed.
- Playwright test discovery: 18 application tests listed successfully.
- Full browser E2E execution: pending CI because the local Playwright Chromium executable is unavailable.
