<!-- PLAN-REVIEW-REPORT -->
# Plan Review: Story 1.6 — Add Conversation Notes

- **Plan**: `context/changes/story-1-6-add-conversation-notes/plan.md`
- **Mode**: Deep
- **Date**: 2026-12-02
- **Verdict**: SOUND
- **Findings**: 2 critical, 6 warnings, 1 observation

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| End-State Alignment | PASS |
| Lean Execution | PASS |
| Architectural Fitness | PASS |
| Blind Spots | PASS |
| Plan Completeness | PASS |

## Grounding

Grounding: 9/9 referenced paths ✓, referenced symbols and callers verified ✓, research↔plan ⚠️ ownership contract drift, plan-brief N/A (not present), Next.js project-structure guidance checked ✓.

## Findings

### F1 — Required Progress block is missing

- **Severity**: ❌ CRITICAL
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Completeness
- **Location**: Entire plan; expected bottom `## Progress` section
- **Detail**: The plan has five `### Phase` sections but no canonical `## Progress` block. It also uses prose `#### Verification` sections rather than the required automated/manual verification bullets. The implementation workflow cannot match phase criteria to progress items and will fail the progress-format contract.
- **Fix**: Add exactly one bottom `## Progress` block with matching `### Phase N` headings and one checked/unchecked item for every phase verification criterion; convert verification criteria into the required automated/manual subsections.
- **Decision**: FIXED — added structured phase headings, automated/manual verification sections, and the canonical `## Progress` block.

### F2 — RLS migration recreates an existing policy without dropping it

- **Severity**: ❌ CRITICAL
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Completeness
- **Location**: Phase 2, change 3 (`plan.md:135-140`)
- **Detail**: `conversation_notes_owner` already exists in `supabase/migrations/20260902082511_create_rls_policies.sql:21-23`. A forward migration that only creates a policy with the same name will fail with a duplicate-policy error before the stronger `EXISTS` condition is applied.
- **Fix**: Specify `drop policy if exists "conversation_notes_owner" on public.conversation_notes;` followed by the replacement policy, and mirror the exact migration in `supabase-test`.
- **Decision**: FIXED — the plan now requires dropping the historical policy before recreating it.

### F3 — Profile timezone is required but absent from the detail-page data flow

- **Severity**: ❌ CRITICAL
- **Impact**: 🔬 HIGH — architectural stakes; think carefully before deciding
- **Dimension**: End-State Alignment
- **Location**: Phase 1 changes 3–4 and Phase 4 change 1 (`plan.md:93-99, 193-203`)
- **Detail**: The plan requires profile-timezone-aware note display, but the proposed page flow loads only the application and notes. Neither the page nor `ConversationNotesReader.list()` receives a timezone. The current page has no timezone lookup (`app/(protected)/applications/[id]/page.tsx:31-46`), and `formatDisplayDate()` is UTC-date-only (`lib/applications/dates.ts:30-34`). The implementer would have to invent the presentation data flow.
- **Fix**: Resolve `getUserTimeZone(createProfileTimeZoneReader(client, userId))` in the detail-page flow and pass the resolved zone to a pure note timestamp formatter; keep raw timestamps in the repository.
- **Decision**: FIXED — the detail-page phase now resolves the profile timezone and passes it to pure note timestamp formatting.

### F4 — Local-noon conversion has no specified implementation or dependency

- **Severity**: ⚠️ WARNING
- **Impact**: 🔬 HIGH — architectural stakes; think carefully before deciding
- **Dimension**: Plan Completeness
- **Location**: Phase 1 changes 3–4 (`plan.md:93-99`)
- **Detail**: Existing helpers validate ISO dates and extract a calendar date, but do not convert an IANA local wall-clock time to a UTC instant (`lib/applications/dates.ts:10-27`). The plan says to use a timezone-aware conversion but names neither a utility nor its invalid/DST behavior. Using `new Date("YYYY-MM-DDT12:00:00")` would use server-local semantics and violate the contract.
- **Fix**: Specify the conversion mechanism and its DST/invalid-local-time behavior, add the helper to the file list, and test it independently.
- **Decision**: FIXED — the plan now names the conversion seam, rejects server-local date parsing, and requires explicit DST/invalid-zone behavior.

### F5 — Current-time and date classification can use different clock instants

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Blind Spots
- **Location**: Phase 1 and Phase 3 date handling (`plan.md:93-95, 163-175`)
- **Detail**: The plan requires both “today” calculation and exact-current-instant persistence but does not require one clock snapshot. Separate `now()` calls around a profile-timezone midnight can classify the selected date as today while persisting an instant from the next calendar date.
- **Fix**: Capture one `currentInstant` per action and pass it through validation and timestamp conversion.
- **Decision**: FIXED — the plan now requires one `currentInstant` snapshot per action for classification and persistence.

### F6 — Persistent composer reset is not covered by the reused recruiter pattern

- **Severity**: ⚠️ WARNING
- **Impact**: 🔬 HIGH — architectural stakes; think carefully before deciding
- **Dimension**: Architectural Fitness
- **Location**: Phase 4 change 5 (`plan.md:217`)
- **Detail**: `RecruiterContactEditor` uses uncontrolled `defaultValue` fields and unmounts after success (`RecruiterContactEditor.tsx:64, 77-79, 107-111`). `ConversationNotesCard` remains mounted. Returning success from `useActionState` will not reliably clear or reset uncontrolled text/date controls.
- **Fix**: Specify controlled values, or define an explicit form-ref reset/key mechanism and a controlled date reset contract for the existing `DatePicker`.
- **Decision**: FIXED — the plan now requires controlled/resettable composer state and an explicit controlled/max-date contract for `DatePicker`.

### F7 — Application-layer ownership enforcement is promised but not designed

- **Severity**: ⚠️ WARNING
- **Impact**: 🔬 HIGH — architectural stakes; think carefully before deciding
- **Dimension**: Blind Spots
- **Location**: Current State Analysis, Phase 2 change 1, Phase 3 changes 1–6 (`plan.md:30, 52, 120-125, 163-175`)
- **Detail**: The Definition of Done requires ownership checks at both application and RLS boundaries, but the proposed action has no application-reader/ownership-verification dependency. `ConversationNotesWriter.insert(applicationId, userId, payload)` can rely on RLS, but that is not an independently tested application-layer check. The plan must choose whether to add a scoped ownership read or make RLS the authoritative repository boundary and revise the claim.
- **Fix A ⭐ Recommended**: Add a scoped application-visibility/ownership port to the action service, check it before insert, and retain the relational RLS defense.
  - Strength: Makes the stated defense-in-depth contract explicit and testable.
  - Tradeoff: Adds one read and another injected dependency to the write path.
  - Confidence: HIGH — matches the existing detail-reader boundary.
  - Blind spot: Query cost under high write volume is not measured.
- **Fix B**: Declare RLS authoritative and remove the independent action/repository ownership requirement from the plan and Definition of Done.
  - Strength: Fewer application queries and a smaller action surface.
  - Tradeoff: Cross-user behavior is then proven primarily by SQL/RLS tests.
  - Confidence: MEDIUM — the existing application layer currently relies on session-bound RLS in several readers.
  - Blind spot: Generic error mapping must remain indistinguishable from not-found behavior.
- **Decision**: FIXED via Fix A — added a session-scoped application visibility port and required the action to check access before insert while retaining RLS.

### F8 — Planned file names and test seams are ambiguous

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Completeness
- **Location**: Phase 2, Phase 3, Phase 4, Phase 5
- **Detail**: The migration path uses placeholders (`<new-forward-only-conversation-notes-rls-migration>`), the project build command is unspecified even though `npm run build` exists, and the component test is listed as both `conversation-notes.test.ts` and `conversation-notes.test.tsx`. Existing detail/action tests mock exact repository exports; those mock updates are not listed, so the first implementation pass will break unrelated tests.
- **Fix**: Name the migration file, use exact repository scripts, choose one component-test filename, and list the required updates to `__tests__/applications/detail.test.tsx` and `__tests__/actions/applications.test.ts` mocks.
- **Decision**: FIXED — the plan now names the migration, uses `npm run build`, standardizes the component test as `.test.tsx`, and lists required existing mock updates.

### F9 — No loading boundary is planned for the slower two-reader detail route

- **Severity**: 👁️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Completeness
- **Location**: Phase 4 detail-page loading (`plan.md:193-203`)
- **Detail**: The plan adds a second server read and discusses load failures but does not specify `loading.tsx` or Suspense UI. The current Next.js guide identifies `loading` as the route convention for loading UI. This is not an acceptance-criteria failure, but it is a user-visible gap worth making explicit.
- **Fix**: Add `app/(protected)/applications/[id]/loading.tsx` with a notes-aware skeleton, or explicitly mark loading UI out of scope.
- **Decision**: FIXED — the plan now includes a route-local `loading.tsx` boundary.
