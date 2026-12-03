# Story 1.6 — Add Conversation Notes: Implementation Plan

## Overview

Implement conversation notes on the existing `/applications/[id]` detail page. An authenticated job seeker can add a non-empty, dated note; notes are persisted in the existing `conversation_notes` table, displayed newest first, and remain independent of application updates and reminder-clock mutations.

The implementation will follow the current App Router layering:

```text
Application detail Server Component
  ├─ application detail reader
  └─ conversation note reader (parallel load)
       ↓ initial notes
ConversationNotesCard (client form only)
  └─ Server Action
       └─ pure validation/date mapping
            └─ injected note writer
                 └─ session-bound Supabase client + RLS
```

The design target is the `02 · APPLICATIONS — FEATURE 1` section in `supabase/docs/nextjoblog-mvp-screens.html`: a `Conversation notes` section in the main detail column, multiline composer, note date control, disabled empty-state Add button, and newest-first note rows. The implementation improves the design HTML with semantic `section`, `ol`, `li`, `time`, labels, and live error messaging.

## Current State Analysis

- `conversation_notes` and its `(application_id, noted_at)` index already exist in `supabase/migrations/20260902082510_create_tables.sql`; no table migration is needed.
- The existing detail page loads one application through `createApplicationDetailReader` and places `ApplicationHero` and `JobDetailsCard` in the main column, with `RecruiterContactCard` in the side column. Notes belong in the main column as a sibling of `JobDetailsCard`.
- The repository and application services already use explicit projections, allow-listed writes, narrow ports, injected Supabase clients, safe provider errors, and testable Server Action factories.
- `RecruiterContactEditor` is the closest interaction pattern for `useActionState`, pending state, retained submitted values, Retry, focus management, and accessibility wiring.
- The global Vitest coverage gate is 80%; `lib/applications/**` has a stricter 90% gate. New pure branches and action/repository seams must be covered accordingly.
- The current note RLS policy checks only `auth.uid() = user_id`. The feature will add a forward-only policy migration requiring both note ownership and ownership of the referenced application, and will mirror it into `supabase-test`.

## Desired End State

An owner opening an existing application sees an accessible Conversation notes card in the responsive main column. Existing notes are ordered by `noted_at DESC, id DESC`. The composer has:

- a labelled multiline textarea with the design placeholder `What did you talk about?`;
- a labelled date input with today as the default and today as the maximum;
- an Add note button disabled for empty or whitespace-only text;
- pending/disabled behavior while saving;
- a generic live error alert with Retry when persistence fails.

On success, the action inserts only a `conversation_notes` row, revalidates the detail route, and returns success. The refreshed server-rendered note list is authoritative; the composer clears its text and resets its date to the server-provided today value. On failure, both submitted text and date remain in the form.

## Scope and Non-Goals

### In scope

- Add one conversation note at a time.
- User-selected current or earlier conversation date.
- Profile-timezone-aware timestamp conversion.
- Newest-first deterministic ordering.
- Authenticated ownership checks at action/repository and database RLS boundaries.
- Responsive, semantic, keyboard-accessible detail UI.
- Unit, repository, action, component, detail-page, SQL/RLS, and CI-only E2E/axe coverage.

### Out of scope

- Editing or deleting notes.
- A time-of-day input or note edit history.
- JSON aggregation or broad joins added to `ApplicationDetail`.
- Client-side Supabase access, polling, optimistic note insertion, or a generic application mutation repository.
- Changes to application status, status history, reminder timestamps, or update-clock fields.
- Unrelated design sections or application-detail redesign.

## Implementation Approach

## Phase 1: Domain contracts, validation, and time handling

#### Files

- `lib/applications/types.ts`
- `lib/applications/limits.ts`
- `lib/applications/messages.ts`
- `lib/applications/conversation-notes.ts` (new pure domain module, or the smallest existing module selected during implementation)
   - `lib/applications/dates.ts` and `lib/applications/time-zone.ts` only where shared helpers must be extended; add the timezone-aware local-date/time-to-UTC helper here unless an existing dependency is introduced deliberately
- `__tests__/lib/applications/conversation-notes.test.ts` (new)

#### Changes

1. Define explicit note types:

   - stored `ConversationNote` with `id`, `applicationId`, `note`, and `notedAt`;
   - `ConversationNoteInput` with `note` and `noted_at_date` form values;
   - `ConversationNoteFormState` for `undefined`, validation failure, persistence failure, and success;
   - focused reader/writer port types in `lib/applications/ports.ts`, including a narrow session-scoped application visibility reader for the write boundary.

2. Add named constants for the note maximum length, backdated normalization hour, field names, labels, placeholder, error copy, and success/reset behavior. Do not inline limits, field names, or repeated messages.

3. Keep pure functions small and composable:

   - read/normalize form values, including trim and NFC normalization;
   - reject blank/whitespace-only values, control characters, overlong values, malformed dates, and future dates;
   - capture one injected `currentInstant` per action and use that same `Date` for both `todayInTimeZone` classification and timestamp persistence;
   - compute today from the captured instant and profile IANA timezone using `todayInTimeZone`;
   - persist the exact injected current instant when the selected date is today;
   - convert an earlier selected date to local noon in the profile timezone, then serialize to UTC with a named, timezone-aware `Intl` conversion helper (or an explicitly added date-time dependency); define deterministic behavior for DST transitions and invalid IANA zones rather than using server-local `new Date("YYYY-MM-DDT12:00:00")` semantics;
   - sort notes by descending `notedAt`, then descending `id` for deterministic ties;
   - format the persisted timestamp in the profile timezone for the UI.

4. Treat the date as the conversation date. The normalized noon timestamp for backdated notes is an implementation detail because the design has no time field; display the local date and time consistently with the existing Feature 1 visual, and document/test that backdated time is normalized rather than user-entered.

5. Keep the clock and timezone injectable. Do not read `new Date()`, browser globals, or profile state from pure helpers.

#### Automated

- Cover valid notes, trimming/NFC normalization, blank and control-character rejection, maximum-length boundaries, malformed/future dates, today exact-instant persistence, backdated noon conversion, Stockholm midnight and DST boundaries, timezone fallback, descending ordering, and equal-timestamp tie ordering.

## Phase 2: Ports, repository, and database security

#### Files

- `lib/applications/ports.ts`
- `lib/applications/repository.ts`
- `__tests__/lib/applications/repository.test.ts`
- `supabase/migrations/20261202120000_strengthen_conversation_notes_rls.sql`
- `supabase-test/supabase/migrations/20261202120000_strengthen_conversation_notes_rls.sql`
- `supabase/tests/database/applications.test.sql`

#### Changes

1. Add focused interfaces rather than expanding `ApplicationWriter`:

   - `ConversationNotesReader.list(applicationId): Promise<ConversationNote[]>`;
   - `ApplicationVisibilityReader.exists(applicationId): Promise<boolean>`;
   - `ConversationNotesWriter.insert(applicationId, userId, payload): Promise<ConversationNote>`.

   The production implementations must be scoped by the session-bound Supabase client. The action checks `ApplicationVisibilityReader.exists(applicationId)` before insert and treats false as a generic inaccessible-application failure. The writer accepts the authenticated user ID from the action boundary; no posted ownership field is accepted. RLS remains the authoritative database defense.

2. Implement explicit Supabase projections and payload allow-lists:

   - select only `id, application_id, user_id, note, noted_at`;
   - order by `noted_at DESC`, then `id DESC`;
   - insert only `application_id`, `user_id`, `note`, and the computed `noted_at`;
   - map provider failures to `ApplicationRepositoryError` without exposing provider messages;
   - treat an inaccessible/missing application or failed ownership boundary as a generic failure.

3. Add a forward-only migration that first drops the historical `conversation_notes_owner` policy, then recreates it with both `using` and `with check` conditions:

   - `drop policy if exists "conversation_notes_owner" on public.conversation_notes;`

   - `auth.uid() = conversation_notes.user_id`;
   - an `exists` query proves `applications.id = conversation_notes.application_id` and `applications.user_id = auth.uid()`.

   Do not edit the historical migration. Copy the migration byte-for-byte into `supabase-test/supabase/migrations/` and verify migration-tree parity.

4. Extend database tests for owner read/insert, owner rejection of another application, cross-user read isolation, spoofed `user_id` rejection, reassignment/update rejection, and cascade deletion. Increase the pgTAP plan count accurately.

5. Before deployment, audit for existing mismatched note/application ownership rows; the plan does not include an automatic data repair because no such rows are currently known.

#### Automated

- Repository tests must assert projections, ordering calls, inserted columns, authenticated user ID, successful mapping, missing/inaccessible rows, and safe error mapping.
- SQL tests must prove the strengthened relational policy and cascade behavior.

## Phase 3: Authenticated Server Action

#### Files

- `lib/applications/save-conversation-note.ts` (new pure/service orchestration)
- `lib/applications/save-conversation-note-action.ts` (new action factory)
- `app/actions/applications.ts`
- `lib/applications/log.ts` and `lib/applications/messages.ts` if new event/copy constants are required
- `__tests__/lib/applications/save-conversation-note.test.ts` (new)
- `__tests__/actions/applications.test.ts`

#### Changes

1. Build a testable action factory matching the recruiter-contact pattern. Dependencies must include session verification, application-visibility reader construction, writer construction, clock/timezone resolution, logging, and revalidation.

2. Parse only the expected `application_id`, `note`, and `noted_at_date` fields. Ignore any posted `user_id`.

3. Call `requireSession()` before persistence. For verification failure, return an error state retaining submitted values. Derive `user_id` only from verified `claims.sub`; missing claims return a generic error and log a safe event.

4. Validate the UUID and note/date input before constructing the writer. Validation failures must not call Supabase or revalidation.

5. After UUID validation, check `ApplicationVisibilityReader.exists(applicationId)` before constructing or calling the writer; an inaccessible application returns the same generic error state as other persistence failures. Resolve the profile timezone through the existing profile timezone reader, using the existing default fallback. Capture the injected clock once as `currentInstant`, use it for date validation and timestamp computation, then insert through the narrow writer and call `revalidatePath(applicationDetailPath(applicationId))` only after a successful insert.

6. On persistence or timezone-reader failure, log only safe error details, return a generic error state with exact submitted text/date, and never include provider details in the returned state.

7. Keep the production export in `app/actions/applications.ts` thin and bound to `requireSession`, `createServerSupabaseClient`, the application-visibility reader, the repository writer, `revalidatePath`, the existing logger, the profile-timezone reader, and the injected/system clock seam. Update `__tests__/actions/applications.test.ts` mocks for every new repository export.

#### Automated

- Test authenticated success, ignored posted ownership, malformed ID, invalid input short-circuit, missing session user ID, verification failure, profile timezone fallback, exact-current-time save, backdated conversion, inaccessible application, provider failure, retained values, safe error output, and detail-path revalidation.

## Phase 4: Detail-page loading and accessible UI

#### Files

- `app/(protected)/applications/[id]/page.tsx`
- `app/(protected)/applications/[id]/loading.tsx` (new route loading boundary)
- `app/(protected)/applications/[id]/_components/ConversationNotesCard.tsx` (new client component)
- `components/ui/FormField.tsx`, `components/ui/Button.tsx`, `components/ui/Alert.tsx`, and `components/ui/DatePicker.tsx`; extend `DatePicker` narrowly with controlled `value`/`onChange` and `maxDate` support if it is used for the composer
- `__tests__/applications/detail.test.tsx`
- `__tests__/applications/conversation-notes.test.tsx` (new)

#### Changes

1. In the detail page, create one cookie-bound Supabase client, resolve the profile timezone with `getUserTimeZone(createProfileTimeZoneReader(client, session.claims.sub))`, and load the application and notes in parallel after authentication and UUID validation. Pass the resolved timezone to `ConversationNotesCard`; keep raw timestamps in the reader and format them with a pure timezone-aware presentation helper:

   ```ts
   const client = await createServerSupabaseClient();
   const [application, notes, timeZone] = await Promise.all([
     createApplicationDetailReader(client).get(id),
     createConversationNotesReader(client).list(id),
     getUserTimeZone(createProfileTimeZoneReader(client, session.claims.sub)),
   ]);
   ```

   Preserve existing verification-failed, malformed-ID, missing-application, generic-load-error, and safe logging behavior. A note-reader failure uses the existing generic detail-load error rather than silently rendering an incomplete notes list.

2. Add `ConversationNotesCard` as a sibling of `JobDetailsCard` in the main column. Do not place notes inside `JobDetailsCard` or the recruiter side-column card.

3. Use shared UI primitives (`Card`, `SectionLabel`, `FormField`, `Button`, `Alert`, and native/date-picker controls as appropriate). Keep all route-specific copy in the applications message module and all numeric limits in the limits module.

4. Use semantic markup:

   - `section` with `aria-labelledby`;
   - labelled `textarea` and date control with linked help/error IDs;
   - ordered `ol`/`li` because order has meaning;
   - `time dateTime="..."` for each persisted timestamp;
   - `aria-live="polite"` for save status and `role="alert"`/assertive semantics for failures;
   - native buttons and visible focus styles.

5. Use `useActionState` with the action injected as a prop for component tests. Keep the text and selected date from the returned error state. Use controlled text/date values (or an explicitly keyed form reset) so a mounted composer reliably clears text and resets the date to the server-provided today value after success. Extend the shared `DatePicker` with controlled `value` and `maxDate` props if needed. Disable Add for blank/whitespace-only text and while pending, and rely on the refreshed RSC tree rather than locally prepending a returned note.

6. Provide Retry using the same form submission and retained values. Do not duplicate submission logic in a separate retry handler.

7. Ensure responsive Tailwind behavior matches the existing shell: stacked single-column content on small screens; notes remain in the main column while recruiter remains in the side column at the desktop breakpoint.

#### Automated

- Component tests cover initial ordering, accessible labels, placeholder, empty/whitespace disabled state, valid enablement, selected date submission, pending disabled state, success reset, failure retention, Retry, keyboard semantics, and axe-friendly normal/error states.
- Detail tests cover parallel reader calls, initial notes, generic load failure, not-found behavior, and placement alongside job details.

## Phase 5: Layered verification and acceptance coverage

#### Files

- `__tests__/lib/applications/conversation-notes.test.ts`
- `__tests__/lib/applications/save-conversation-note.test.ts`
- `__tests__/lib/applications/repository.test.ts`
- `__tests__/actions/applications.test.ts`
- `__tests__/applications/conversation-notes.test.tsx`
- `__tests__/applications/detail.test.tsx`
- `supabase/tests/database/applications.test.sql`
- `e2e/applications.spec.ts`
- `e2e/helpers/applications.ts` only when a reusable note fixture/helper is needed

#### Acceptance matrix

| Requirement | Automated coverage |
| --- | --- |
| Save current note with current date/time | action/service test, component test, CI E2E reload test |
| Three notes newest first | pure ordering test, repository query test, detail/component test, CI E2E |
| Backdated note | date conversion tests, action test, CI E2E ordering test |
| Empty/whitespace disabled | pure validation test, component test, CI E2E no-op test |
| Save failure retains text/date and offers Retry | action test, component Retry test, CI request-failure test |
| Ownership isolation | repository/action tests, SQL/RLS tests, CI cross-user test |
| No reminder/status-clock mutation | SQL/E2E assertion that only `conversation_notes` changes |
| Accessibility | semantic role/name assertions, keyboard tests, axe in normal and error states |

#### Commands and quality gates

Run the repository-supported commands during implementation:

- `npm run test:run`
- `npm run test:coverage`
- `npm run typecheck`
- `npm run lint`
- `npm run build`
- `supabase test db` for SQL/RLS changes
- `npm run test:e2e` in CI with the existing Supabase/Playwright setup

Local macOS Chromium execution is not required by the repository’s established convention; CI is authoritative for browser tests.

The final change must keep global coverage at or above 80% and `lib/applications/**` at or above 90%, with no threshold exclusions added for the feature.

## Risks and Mitigations

- **Date-only timestamp ambiguity:** centralize conversion with an injected clock/timezone and named noon normalization; specify the conversion helper’s DST/invalid-zone behavior and test midnight and DST boundaries.
- **Cross-tenant association:** enforce application ownership in both the action/repository boundary and relational RLS policy.
- **Duplicate note after save:** use Server Action revalidation as the source of truth; do not locally prepend the returned note.
- **Partial detail rendering:** use `Promise.all`, not `Promise.allSettled`, so a missing notes list cannot look like an empty list.
- **Provider-error leakage:** map Supabase failures to safe domain errors and assert returned states do not contain raw messages.
- **Scope drift:** do not modify status/reminder logic, broad application projections, unrelated design sections, or note edit/delete behavior.

## Definition of Done

- All acceptance criteria pass.
- Notes are stored only in `conversation_notes`; application fields, status history, and reminder clocks are unchanged.
- RLS and application-layer ownership checks prevent cross-user reads/inserts.
- UI matches the focused Feature 1 design while using semantic, accessible HTML and reusable primitives.
- Failure retains the user’s text/date and exposes Retry.
- Unit, component, action, repository, SQL/RLS, typecheck, lint, build, and CI E2E/axe checks pass.
- Coverage remains at least 80% globally and at least 90% for `lib/applications/**`.
- `change.md` status is updated to `planned` before implementation begins.

## Progress

### Phase 1: Domain contracts, validation, and time handling

#### Automated

- [x] 1.1 Add note contracts, constants, validation, timezone conversion, ordering, and pure-function tests. — ab76140

### Phase 2: Ports, repository, and database security

#### Automated

- [x] 2.1 Add focused note ports, repository projections/writes, forward-only RLS migrations, and SQL/RLS tests. — 39f4c6d
- [x] 2.2 Verify repository projections, ordering, allow-listed writes, safe errors, and relational policy behavior. — 39f4c6d

### Phase 3: Authenticated Server Action

#### Automated

- [x] 3.1 Add the testable authenticated note action/service and action coverage. — 264c9a2

### Phase 4: Detail-page loading and accessible UI

#### Automated

- [x] 4.1 Add parallel detail loading, the notes card/composer, accessibility coverage, and detail-page tests. — 3771f89
- [x] 4.2 Verify component accessibility/state behavior and detail-page loading/error/placement behavior. — 3771f89

### Phase 5: Layered verification and acceptance coverage

#### Automated

- [x] 5.1 Run unit, coverage, typecheck, lint, build, database, and CI E2E/axe verification. — 4bbe450

#### Manual

- [x] 5.2 Verify the focused Applications Feature 1 visual treatment and responsive layout. — 4bbe450
