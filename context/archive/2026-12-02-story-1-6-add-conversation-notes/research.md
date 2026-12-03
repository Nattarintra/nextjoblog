---
date: 2026-12-02T21:28:03+01:00
researcher: Natta
git_commit: 24f5eee4c2d950d571cb2bc06272f35b22e6a458
branch: story-1-6-add-conversation-notes
repository: nextjoblog
topic: "Research Story 1.6 conversation notes implementation scope and reusable application patterns"
tags: [research, codebase, applications, conversation-notes, supabase, testing, accessibility]
status: complete
last_updated: 2026-12-02
last_updated_by: Natta
last_updated_note: "Added follow-up research resolving the four Story 1.6 planning questions."
---

# Research: Story 1.6 — Add conversation notes

**Date**: 2026-12-02T21:28:03+01:00  
**Researcher**: Natta  
**Git Commit**: `24f5eee4c2d950d571cb2bc06272f35b22e6a458`  
**Branch**: `story-1-6-add-conversation-notes`  
**Repository**: `nextjoblog`

## Research Question

Explore the codebase for `story-1-6-add-conversation-notes`, read its task, inspect only the `02 · APPLICATIONS — FEATURE 1` section of the MVP screens design, inspect the Supabase schema, identify reusable components and architecture boundaries, and define a maintainable implementation and test strategy meeting at least 80% coverage with SOLID, accessibility, Next.js App Router, and Tailwind conventions.

The requested schema filename `supabase/docs/Nextjoblog-supabase-schema.md` is not present. The canonical English schema in this checkout is `supabase/docs/nextjoblog-supabase-schema-en.md`.

## Summary

Story 1.6 is not implemented in the application code yet. The database table and index already exist; follow-up security research recommends one forward-only migration to strengthen the existing RLS policy so notes can only reference applications owned by the same user.

The implementation should extend the existing `/applications/[id]` detail route with a route-local `ConversationNotesCard`/composer in the main column. Notes should remain a separate related-data boundary rather than being added to `ApplicationDetail` as a broad joined field or folded into `JobDetailsCard`.

Recommended vertical slice:

1. Add note types, limits, messages, date handling, validation, and deterministic ordering helpers under `lib/applications/`.
2. Add focused `ConversationNotesReader` and `ConversationNotesWriter` ports and Supabase repository methods.
3. Add a thin authenticated Server Action that derives `user_id` from the verified session, validates the application ID and note, inserts only into `conversation_notes`, and revalidates the detail route.
4. Add a client notes component using the existing `Card`, `SectionLabel`, `FormField`, `Button`, `Alert`, `DatePicker`/date control, and action-state/retry patterns.
5. Add unit, repository, action, component, SQL/RLS, and CI-only E2E/axe coverage for every acceptance criterion.

The focused design resolves the story’s open ordering question: notes are shown with the most recent first. The database’s `(application_id, noted_at)` index supports this query. A deterministic secondary order should be added for equal timestamps.

## Detailed Findings

### Story requirements

The story defines a one-to-many note list, distinct from the single recruiter contact, stored in `conversation_notes` (`context/changes/story-1-6-add-conversation-notes/change.md:12-21`). It requires:

- save a valid note with the current date/time and display it;
- show multiple notes newest first;
- allow a user-selected earlier date;
- disable Add for empty or whitespace-only input;
- preserve note text and show an error plus Retry when persistence fails;
- exclude editing and deleting notes from this story (`change.md:23-42`).

Adding a note must not update the application row, status history, or reminder clocks (`change.md:19-21`). The write path should therefore insert into `conversation_notes` only.

### Design reuse: Applications Feature 1

The requested design section begins at `supabase/docs/nextjoblog-mvp-screens.html:3093`. The detail templates show the target note UI at `:3463-3478`:

- `Conversation notes` section label;
- an `Add a note` label;
- a multiline input with placeholder `What did you talk about?`;
- a date input with accessible label `Note date`;
- an initially disabled `Add note` button;
- note rows containing date/time and text;
- the newest note first in the example.

The same section places notes in the main detail column and recruiter information in the side column (`nextjoblog-mvp-screens.html:3399-3542`). The rejected-application template also keeps the notes section visible (`:3601-3607`), which supports making notes a reusable detail component rather than coupling it to a particular status.

Recommended semantic structure:

```text
section[aria-labelledby]
  heading
  form
    label + textarea
    label + date control
    submit button
  ol
    li
      time
      note text
```

Use an ordered list because display order is meaningful, and `<time dateTime="...">` for accessible, machine-readable timestamps. The design HTML uses generic `div`s, but the implementation should improve semantics without changing the visual language.

### Existing route and component boundaries

The App Router detail page is already the correct integration point (`app/(protected)/applications/[id]/page.tsx:22-64`): it authenticates through `requireSession`, awaits the Next.js 16 `params` promise, validates the UUID, reads the application, handles load failure, and uses `notFound()` for malformed, missing, or RLS-hidden records.

The current detail composition is a responsive main/side grid (`page.tsx:48-62`): `ApplicationHero` and `JobDetailsCard` occupy the main column, while `RecruiterContactCard` occupies the side column. Add notes to the main-column composition as a sibling of `JobDetailsCard`; do not put notes inside `JobDetailsCard`, whose responsibility is data-driven job-detail rendering (`app/(protected)/applications/[id]/_components/JobDetailsCard.tsx:10-28`).

Reusable primitives and patterns:

- `Card` for the notes container (`components/ui/Card.tsx:3-8`);
- `SectionLabel` for the section heading (`components/ui/SectionLabel.tsx:3-11`);
- `Button` for consistent focus rings, touch targets, disabled, and pending states (`components/ui/Button.tsx:25-63`);
- `FormField` for label, error, help text, `aria-invalid`, and `aria-describedby` wiring (`components/ui/FormField.tsx:28-95`);
- `DatePicker` for keyboard-accessible date selection if the native date input is insufficient (`components/ui/DatePicker.tsx:34-147`);
- `Alert` with `tone="danger"` for the live save-failure region and Retry action (`components/ui/Alert.tsx:6-49`);
- `Toast` for optional success confirmation, following the recruiter-contact implementation;
- the recruiter editor’s `useActionState`, injected submit function, pending state, retained values, Retry, focus management, and Escape handling (`RecruiterContactEditor.tsx:48-117`).

Keep route-specific UI in `app/(protected)/applications/[id]/_components/`, domain and data-access logic in `lib/applications/`, and the production-bound Server Action in `app/actions/applications.ts`. This matches the project documentation (`docs/applications.md:7-17`) and the Next.js project-structure guidance in `node_modules/next/dist/docs/01-app/01-getting-started/02-project-structure.md:53-100`.

### Supabase schema and access control

The canonical schema defines `conversation_notes` (`supabase/docs/nextjoblog-supabase-schema-en.md:202-215`):

- `id uuid`;
- `application_id uuid` with `on delete cascade`;
- `user_id uuid`;
- required `note text`;
- `noted_at timestamptz default now()`;
- index on `(application_id, noted_at)`.

The original table migration already creates this table and index (`supabase/migrations/20260902082510_create_tables.sql:87-95`). The table itself needs no migration, but the follow-up security decision adds a forward-only RLS policy migration. The canonical schema and migration files contain unrelated historical drift in other application columns; it does not affect the note table and should not be widened as part of this story.

RLS currently permits rows where `auth.uid() = user_id` (`supabase/docs/nextjoblog-supabase-schema-en.md:285-287`, `supabase/migrations/20260902082511_create_rls_policies.sql:21-23`). The application must still enforce ownership correctly at the action boundary:

- call `requireSession()`;
- derive `user_id` only from verified `claims.sub`;
- ignore any posted `user_id`;
- validate the application ID as a UUID;
- ensure the target application is visible to the authenticated user before inserting, because the note policy itself checks the note’s `user_id` and does not independently prove ownership of the referenced application.

The safest immediate design is a session-bound Supabase client plus an ownership check through the existing application detail reader or a repository method that scopes the application. A stronger future defense could add an RLS `exists` condition against the owning application, but that is not required to implement the story if the action/repository boundary is tested and enforced.

### Data and time decisions

The UI asks for a date while the database stores a timestamp. This must be made explicit in the plan and tests. The recommended contract is:

- today: use the current time in the user’s profile timezone, converted to a timestamptz;
- a backdated date: combine the selected local date with a deterministic default time, or define the product rule before implementation;
- display: format the stored timestamp in the user’s profile timezone;
- query: order by `noted_at DESC`, then `id DESC` (or an equivalent stable secondary key) to make same-timestamp ordering deterministic.

The existing profile timezone reader and application date/time helpers provide suitable seams (`lib/applications/time-zone.ts`, `lib/applications/dates.ts`). Do not hide the timezone or current clock in a global; inject a clock/timezone dependency into pure/service functions where required.

### Existing application architecture and SOLID fit

The codebase already separates presentation, domain, services, repositories, and Supabase construction:

- `lib/applications/ports.ts:9-27` defines small reader/writer interfaces;
- `lib/applications/repository.ts:24-29, 65-150` uses explicit selected columns, allow-listed writes, injected clients, and safe provider errors;
- `lib/applications/save-recruiter-contact.ts:11-53` shows pure orchestration with injected dependencies;
- `lib/applications/save-recruiter-contact-action.ts:27-61` shows a testable Server Action factory.

Apply the same boundaries to notes:

- SRP: note validation, time conversion, persistence, action orchestration, rendering, and form state should be separate responsibilities;
- ISP: add focused note reader/writer ports rather than expanding `ApplicationWriter` or creating a generic mutable application repository;
- DIP: inject Supabase-backed ports, session checks, logging, revalidation, and the clock into orchestration code;
- OCP: use data-driven note display/order helpers and named limits/messages so future note metadata can be added without modifying unrelated application flows;
- testability: keep normalization, blank detection, date conversion, and ordering pure; use fake ports for action and component tests;
- maintainability: explicit payload allow-lists, no raw SQL in application code, no magic lengths, and no hidden browser globals.

Do not broaden the existing `ApplicationDetail` query with a JSON aggregation or an unbounded join. Notes are a separate list and should have an explicit related-data reader, preserving the existing single-row detail projection (`lib/applications/repository.ts:25-29, 116-129`).

## Test Strategy and Coverage

The project already enforces a stronger threshold than the requested minimum: global lines/statements/functions/branches are 80%, and `lib/applications/**` is 90% (`vitest.config.mts:13-33`). Vitest runs jsdom tests from `__tests__/**/*.test.{ts,tsx}` (`vitest.config.mts:5-12`); Playwright E2E and axe checks are the established browser layer (`playwright.config.ts:3-29`, `e2e/helpers/supabase-admin.ts:24-68`).

Required coverage matrix:

| Layer         | Scenarios                                                                                                                                                                                                                                                   |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pure domain   | valid note; empty/whitespace; control characters; max length; normalization; today/backdated date conversion; descending sort; deterministic tie order                                                                                                      |
| Repository    | note read projection; `noted_at DESC` plus tie-breaker; insert allow-list; authenticated `user_id`; provider failure mapping; inaccessible application/row                                                                                                  |
| Server Action | authenticated success; posted `user_id` ignored; malformed application ID; validation short-circuit; retained values on persistence failure; generic error without provider detail; revalidation                                                            |
| Component     | notes render newest first; accessible textarea/date labels; Add disabled for empty and whitespace; enabled for valid text; selected date submitted; success prepends/refreshes; failure retains text/date; Retry; pending disabled; keyboard/a11y semantics |
| Detail page   | initial notes load, load failure, existing not-found/session behavior, responsive main-column placement                                                                                                                                                     |
| SQL/RLS       | owner can read/insert notes for owned applications; another user cannot read or insert against the application; application deletion cascades notes                                                                                                         |
| E2E/axe       | current-dated save and reload; three-note newest-first order; backdated note order; whitespace no-op; save failure and Retry; cross-user isolation; no reminder/status-clock mutation; axe on normal and error states                                       |

Existing tests to extend or mirror:

- detail route behavior: `__tests__/applications/detail.test.tsx:40-108`;
- recruiter action-state and Retry behavior: `__tests__/applications/recruiter-contact.test.tsx:48-134`;
- authenticated action seams: `__tests__/actions/recruiter-contact.test.ts:21-136`;
- repository query assertions and safe errors: `__tests__/lib/applications/repository.test.ts:150-211`;
- E2E persistence/isolation/axe patterns: `e2e/applications.spec.ts:55-114, 204-290, 348-392`.

The behavioral acceptance matrix covers all five acceptance-criteria groups and should keep the feature above 80% while satisfying the stricter application-domain threshold when all new pure branches are tested.

## Architecture Insights

The project’s best-fit flow is:

```text
Server detail page
  ├─ existing application reader
  └─ conversation-note reader
       ↓ initial notes
Client ConversationNotesCard
  └─ Server Action (useActionState)
       └─ pure validation/time mapping
            └─ injected note writer
                 └─ session-bound Supabase client + RLS
```

This keeps the initial detail read server-side, keeps the composer interactive only where needed, and avoids client-side Supabase access or broad application mutation abstractions.

## Historical Context

- `context/archive/2026-11-26-view-application-list-and-details/research.md` identified the main/side detail composition and deferred conversation notes to this story.
- `context/archive/2026-11-30-save-recruiter-contact/research.md` and `plan.md` established the current narrow-port, injected dependency, route-local component, accessible form, responsive Tailwind, and coverage patterns now present in the live code.
- `docs/applications.md:7-17, 31-42` documents the current page/service/repository/UI/test layering and CI-only E2E convention.

## Code References

- `context/changes/story-1-6-add-conversation-notes/change.md:12-42` — story, acceptance criteria, dependencies, and out-of-scope decisions.
- `supabase/docs/nextjoblog-mvp-screens.html:3093-3716` — focused Applications Feature 1 design section; notes specifically at `:3463-3478`.
- `supabase/docs/nextjoblog-supabase-schema-en.md:202-215, 285-287` — note table/index and RLS policy.
- `supabase/migrations/20260902082510_create_tables.sql:87-95` — existing note table migration.
- `app/(protected)/applications/[id]/page.tsx:22-64` — authenticated detail route and responsive composition.
- `app/(protected)/applications/[id]/_components/RecruiterContactEditor.tsx:48-117` — closest reusable action-state, retry, focus, and accessibility pattern.
- `lib/applications/ports.ts:9-27` — narrow reader/writer port convention.
- `lib/applications/repository.ts:24-29, 116-150` — explicit projections, injected Supabase client, and safe repository errors.
- `components/ui/FormField.tsx:43-95` — semantic label/error/ARIA wiring.
- `vitest.config.mts:5-33` — test discovery and coverage thresholds.

## Open Questions for Planning

1. What exact time policy should convert a date-only backdated note into `noted_at`? The current design exposes no time field, so the plan must choose and test a deterministic rule.
2. Should notes be loaded in parallel with the application detail or through a dedicated detail service that returns both? Either is compatible with the current route; a dedicated related-data reader best preserves interface segregation.
3. Should successful save clear the composer, retain the date, or reset both? The story requires the note to appear and only specifies retention on failure; choose a consistent post-success state in the plan.
4. Should the stronger application-ownership check be implemented in the repository/action only, or should the note RLS policy be strengthened with an `exists` condition? The current policy is sufficient only when the application boundary is correctly enforced.

## Verification Notes

No source files were edited during research except the requested change metadata and this research artifact. The first attempted coverage command included the unsupported Vitest option `--runInBand`; the repository’s supported command is `npm run test:coverage`. A subsequent run was started but interrupted before a final coverage report was available, so no baseline coverage number is claimed here.

## Follow-up Research 2026-12-02T21:35:25+01:00

This follow-up resolves the four open planning questions using the current date/time helpers, App Router loading conventions, Server Action behavior, Supabase policies, SQL tests, and archived application decisions.

### 1. Date-only input to `noted_at`

Decision: use the user’s profile IANA timezone and an injected clock.

1. Resolve the profile timezone through `getUserTimeZone()`. It reads `profiles.timezone` and falls back to `Europe/Stockholm` when missing, invalid, or unavailable (`lib/applications/time-zone.ts:3-22`).
2. Compute the user’s today value with `todayInTimeZone(now, timeZone)`, not server UTC (`lib/applications/dates.ts:20-27`).
3. If the selected date is today, persist the exact injected current instant (`now.toISOString()`). This satisfies the happy-path requirement that a current note carries the current date and time.
4. If the selected date is earlier than today, interpret it as `12:00:00` local time in the profile timezone and serialize the resulting instant to UTC. Noon is deterministic and avoids most midnight/DST ambiguity; the implementation must use a timezone-aware conversion rather than `new Date("YYYY-MM-DDT12:00:00")`.
5. Reject future dates server-side and constrain the date control to today. Client restrictions are UX only; the action remains authoritative.

The product meaning should be explicit: the date is the conversation date, while the time for a backdated note is a normalization value because the design exposes no time field. To avoid implying that noon was the actual conversation time, the display should show the selected date and either omit the time for normalized backdated values or label it as a logged/normalized time. If the existing design’s date-time visual must be preserved unchanged, show the normalized time consistently and cover it in copy/tests.

This follows the earlier application-date decision to compute calendar dates in the profile timezone around midnight and DST (`context/archive/2026-11-17-log-a-new-application-with-required-fields/research.md:198-202`). Required tests include Stockholm midnight boundaries, DST transitions, today exact-instant persistence, backdated noon conversion, invalid/future rejection, timezone fallback, and profile-timezone display.

### 2. Loading boundary

Decision: keep notes behind a separate `ConversationNotesReader` and invoke it in parallel with the existing application detail reader after authentication and UUID validation.

```ts
const [application, notes] = await Promise.all([
  applicationReader.get(id),
  conversationNotesReader.list(id),
]);
```

Both readers should share the cookie-bound Supabase client. This preserves the existing narrow application projection (`lib/applications/repository.ts:25-29, 116-129`), avoids a JSON aggregation or broad join, and removes unnecessary sequential latency. It also matches the page’s responsibility as the orchestration layer (`app/(protected)/applications/[id]/page.tsx:22-46`) and the documented page/service/repository layering (`docs/applications.md:7-17`).

Error contract:

- Any reader failure uses the existing generic detail-load error unless the implementation deliberately adds a notes-local error state as a separately designed UX.
- A missing application still resolves to `notFound()` after both reads complete.
- The notes reader returns the explicit `noted_at DESC, id DESC` order.
- Tests must verify both readers are invoked, application failures preserve the existing page error behavior, note-read failures do not leak provider details, and initial notes are rendered in repository order.

`Promise.allSettled` is not recommended for the first implementation: silently rendering a usable application with missing notes can make a user believe their notes do not exist. A notes-specific degraded state can be introduced later if product explicitly prefers partial rendering.

### 3. Successful composer state

Decision: after success, clear the textarea, reset the date to the server-provided today value, keep the composer mounted, and use the refreshed server-rendered note list as the source of truth.

The Server Action should return success, call `revalidatePath(applicationDetailPath(applicationId))`, and let the current Server Action response carry the updated RSC tree. Next’s Server Action guidance documents that revalidation re-renders the current route and includes the updated RSC payload (`node_modules/next/dist/docs/01-app/02-guides/server-actions.md:34-47`). This is safer than locally prepending the returned note, which can duplicate the row when the refreshed server tree arrives.

Resetting the date to today is preferable to retaining a backdated value: retaining yesterday’s date makes an accidental second backdated note likely. On failure, retain both the textarea and selected date exactly as submitted and expose the existing generic Alert plus Retry pattern from `RecruiterContactEditor.tsx:48-117`.

Success tests should verify:

- the action returns the persisted outcome and revalidates the detail path;
- the textarea clears;
- the date resets to today in the user’s profile timezone;
- the saved note appears once at the top after the refreshed server render;
- a backdated note retains its selected date in the list;
- a failure preserves both fields and Retry resubmits them;
- pending disables Add.

### 4. Ownership enforcement and RLS

Decision: strengthen RLS now and retain action/repository checks as defense in depth.

The current policy only checks `auth.uid() = user_id` (`supabase/migrations/20260902082511_create_rls_policies.sql:21-23`). Since `application_id` is only a foreign key (`supabase/migrations/20260902082510_create_tables.sql:87-95`), an authenticated user could insert a note with their own `user_id` attached to another user’s application ID. They could not read the owner’s notes, but the database would accept a cross-tenant association.

Add a forward-only migration that replaces the policy with both ownership checks:

```sql
using (
  auth.uid() = user_id
  and exists (
    select 1 from public.applications
    where applications.id = conversation_notes.application_id
      and applications.user_id = auth.uid()
  )
)
with check (
  auth.uid() = user_id
  and exists (
    select 1 from public.applications
    where applications.id = conversation_notes.application_id
      and applications.user_id = auth.uid()
  )
)
```

Do not edit the original migration. Mirror the new migration into `supabase-test/supabase/migrations/`, as required by `supabase/migrations/README.md:1-12`. No table or index migration is needed. Before deployment, audit for existing mismatched rows with a join between `conversation_notes` and `applications`.

The application layer remains necessary: derive `user_id` from `requireSession().claims.sub`, ignore posted ownership fields, validate the application UUID, verify the application is visible to the session, and map inaccessible rows to a generic failure. This follows `lib/applications/save-recruiter-contact-action.ts:27-61` and the session-bound client boundary in `lib/supabase/server.ts:7-26`.

SQL tests must cover owner read/insert, owner rejection of another application, cross-user read isolation, cross-user insert rejection with a spoofed or own `user_id`, update reassignment rejection, and cascade deletion. Increase the pgTAP plan count when adding assertions, following `supabase/tests/database/applications.test.sql:3` and its existing cross-user checks at `:108-120`.

### Resolved planning contract

The implementation plan should therefore commit to:

- profile-timezone-aware date conversion with injected clock and explicit backdated normalization;
- separate note reader/writer ports, loaded in parallel with the application detail;
- server-authoritative post-save refresh, with composer reset to today and failure retention;
- strengthened relational RLS plus action/repository ownership checks;
- unit, repository, action, component, SQL/RLS, and E2E tests for each decision boundary.
