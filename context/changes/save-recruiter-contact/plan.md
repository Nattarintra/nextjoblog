# Save Recruiter Contact Details Implementation Plan

## Overview

Implement Story 1.5 so a job seeker can save one recruiter or hiring-manager name and optional contact text on an existing application. The feature will reuse the current application detail, Server Action, Supabase/RLS, form-control, dialog, toast, and test patterns while keeping recruiter logic isolated from broader application editing.

## Current State Analysis

The `applications` table and its original migration already contain nullable `recruiter_name` and `recruiter_contact` columns, and the owner RLS policy already allows the authenticated owner to update the row. No database migration is indicated for this checkout.

The current detail route reads an application through `createApplicationDetailReader`, then renders `ApplicationHero` and `JobDetailsCard` in a single-column container. The detail projection and `ApplicationDetail` type omit recruiter fields. The persistence layer has an insert-only `ApplicationWriter`, so adding a broad update method would weaken interface segregation.

The existing codebase provides the required seams: pure text normalization and validation utilities, injected Supabase repositories, `requireSession()` authentication, `useActionState` form handling, `Dialog` focus/Escape behavior, `FormField`/`TextInput` ARIA wiring, `Button` pending state, `Alert` retry UI, and `Toast` success feedback. The application-domain coverage gate is 90% for lines, statements, functions, and branches; the global gate is 80%.

The design’s Applications Feature 1 detail screen places Recruiter in a separate side column, shows a name-only state with “No contact details saved,” exposes an `aria-label="Edit recruiter"` control, and uses a generic “Changes saved” confirmation. The editor template is not specified, so the resolved design choice is a focused dialog that preserves the detail-page context.

## Desired End State

An authenticated owner opening `/applications/[id]` sees recruiter information when present, including name-only and empty states. The recruiter card is placed in a responsive main/side detail shell: stacked on mobile and in the side column on desktop.

The owner can open an accessible dialog, enter a name and optional flexible contact value, save a replacement or name-only contact, or clear both values. Invalid contact-only input is rejected with a field-linked “Name is required” error. Save failures keep the entered values and offer retry; successful saves return the authoritative updated contact, close the dialog, update the card, and show the design-aligned “Changes saved” toast.

The implementation is verified by unit, repository, Server Action, component/detail, SQL/RLS, typecheck, lint, and coverage tests. E2E and axe scenarios are defined for CI and are not required to run on the local macOS 13 environment.

### Key Discoveries:

- `supabase/docs/nextjoblog-supabase-schema-en.md:102-128` and `supabase/migrations/20260902082510_create_tables.sql:44-45` already define the two nullable recruiter columns.
- `supabase/docs/nextjoblog-supabase-schema-en.md:269-275` and `supabase/migrations/20260902082511_create_rls_policies.sql:9-11` provide owner-only application access; browser-submitted ownership must never be trusted.
- `lib/applications/types.ts:58-67` and `lib/applications/repository.ts:24-27,114-127` omit recruiter fields from the detail model/projection while list summaries must remain unchanged.
- `lib/applications/ports.ts:8-21` has an insert-only writer; a focused contact-update port preserves ISP and keeps future update capabilities independent.
- `components/ui/Dialog.tsx:8-63`, `components/ui/FormField.tsx:28-95`, `components/ui/TextInput.tsx:8-23`, `components/ui/Button.tsx:37-63`, and `components/ui/Toast.tsx:3-31` cover the required accessible interaction primitives.
- `vitest.config.mts:13-33` sets the 80% global and 90% `lib/applications/**` coverage thresholds.

## What We're NOT Doing

- Adding a database migration or changing the existing recruiter columns/RLS policy unless verification discovers schema drift.
- Supporting multiple contacts, a contacts table, contact history, or contact-specific outbound email/phone actions.
- Parsing or validating email and phone formats; contact remains flexible trimmed text.
- Building the full `/applications/[id]/edit` form from Story 1.8.
- Implementing status history, conversation notes, CV/cover-letter cards, or other future detail-side sections.
- Adding client-side Supabase mutations, a generic application update repository, or trusting posted `user_id` values.
- Running Chromium E2E locally on macOS 13; those checks belong to CI.

## Implementation Approach

Keep the existing Server Component → Server Action → injected domain/repository → Supabase/RLS boundary. Add a small recruiter domain contract and pure normalizer/validator, a detail-only read projection, and a narrow `ApplicationContactWriter` with an allow-listed update payload. The Server Action derives ownership from the verified session, validates only the expected form fields, returns structured state on validation/persistence failure, and returns the updated contact on success.

Compose a route-local `RecruiterContactCard` and client dialog editor beside the existing hero/job-details components. Reuse shared UI primitives and the established form-state pattern rather than coupling recruiter editing to `ApplicationFormFields`. Keep display formatting and initials derivation pure and local to the recruiter feature.

## Critical Implementation Details

### User experience spec

The dialog remains open until the Server Action succeeds. On failure it preserves the submitted values, marks the relevant field or save alert, and keeps retry available. On success it closes, restores focus to the trigger, updates the card with the returned contact, and announces `Changes saved` / `Recruiter details saved.` through the existing toast contract. Escape and Cancel close without mutation and restore focus.

### State sequencing

The action must authenticate before persistence and keep `redirect()` outside `try/catch` if any shared action helper uses redirects. On success, the action returns the authoritative updated contact, calls `revalidatePath` for the current `/applications/[id]` route, and the client updates the card from that returned contact; the client must not rely on optimistic data or a second broad fetch. Tests cover both the immediate card update and reload persistence. An update that affects no owner-visible row is treated as not found without exposing whether another user owns the ID.

## Phase 1: Domain Contract and Persistence

### Overview

Add the typed recruiter contact contract, pure validation/normalization, detail projection, and focused repository port. Preserve the current list model, insert path, provider-error boundary, and no-mass-assignment guarantees.

### Changes Required:

#### 1. Recruiter domain types, limits, messages, and pure validation

**Files**: `lib/applications/types.ts`, `lib/applications/limits.ts`, `lib/applications/messages.ts`, `lib/applications/validation.ts`, plus a focused recruiter domain/helper module under `lib/applications/` if needed.

**Intent**: Represent stored recruiter values as nullable fields and submitted values as strings. Normalize by trimming and NFC-normalizing, convert blank values to `null`, allow name-only values, reject contact-only values with the required-name message, and apply named maximum-length/control-character rules without email/phone parsing.

**Contract**: Expose a stable `RecruiterContact` value shape (`recruiterName`/`recruiterContact` nullable), a form input shape, a field-error shape keyed to recruiter fields, and a pure validation/normalization result that the action and tests can consume. Define named constants for field names, limits, labels, empty-state copy, save-failure copy, toast copy, and dismiss labels; do not add magic lengths or duplicate messages.

#### 2. Application detail model and projection

**Files**: `lib/applications/types.ts`, `lib/applications/repository.ts`, and affected application fixtures/tests.

**Intent**: Make recruiter fields available only where the detail screen needs them. Keep `ApplicationSummary`, list columns, insert idempotency, and the existing new-application contract unchanged.

**Contract**: `DETAIL_COLUMNS` must explicitly include `recruiter_name` and `recruiter_contact`; `ApplicationDetail` must require those properties as nullable values. Refactor the current `ApplicationDetail = NewApplicationRecord` alias into a shared application base plus an explicit detail type, keeping `NewApplicationRecord`, `toInsertRow()`, the insert contract, and existing insert fixtures unchanged. Existing detail fixtures and typed records must be updated to make the new read contract explicit.

#### 3. Narrow contact update port and Supabase repository implementation

**Files**: `lib/applications/ports.ts`, `lib/applications/repository.ts`.

**Intent**: Add a dedicated update capability rather than expanding `ApplicationWriter` into a general mutable interface. The repository must update only the two recruiter columns, scope by application ID and authenticated owner where the current boundary supports it, and map provider failures to `ApplicationRepositoryError`.

**Contract**: Define `ApplicationContactWriter.updateRecruiterContact(applicationId, contact): Promise<RecruiterContact | null>` or the equivalent explicit outcome selected by the existing repository conventions. The update payload is an allow-list containing only `recruiter_name` and `recruiter_contact`; a missing visible row returns `null`, and a provider error never leaks raw provider details.

### Success Criteria:

#### Automated Verification:

- Recruiter domain tests cover name plus contact, name only, contact only rejection, blank/blank clearing, whitespace/NFC normalization, control characters, and maximum-length failures.
- Repository tests verify recruiter fields in the detail projection, two-column-only updates, replacement/name-only/clear behavior, inaccessible-row handling, and `ApplicationRepositoryError` mapping.
- Existing application insert/list tests continue to pass with unchanged list and insert contracts.
- Application-domain coverage remains at or above 90% for lines, statements, functions, and branches.

#### Manual Verification:

- Review the changed types, port, and repository code for explicit names, allow-listed columns, no hidden globals, and no generic update abstraction.

## Phase 2: Authenticated Mutation Flow

### Overview

Add the Server Action and its testable orchestration boundary for saving recruiter details. It must follow the current session, form-state, error-preservation, and Supabase construction patterns.

### Changes Required:

#### 1. Recruiter form parsing and Server Action

**Files**: `app/actions/applications.ts`, recruiter-focused helpers under `lib/applications/` as required, and shared action message/type files where appropriate.

**Intent**: Accept only the expected application ID, recruiter name, and recruiter contact fields. Authenticate with `requireSession()`, derive ownership from verified `claims.sub`, validate normalized values before writing, call the injected contact writer, and return structured failure state or the updated contact on success.

**Contract**: The action must ignore any posted `user_id`; contact-only submissions must not call the writer; validation and persistence failures must return submitted values plus stable errors; an inaccessible application must be handled as not found/generic failure without ownership disclosure. Successful state must contain the authoritative updated contact for the client editor and trigger detail revalidation/refresh according to the current App Router pattern.

#### 2. Action dependency seams and error behavior

**Files**: `app/actions/applications.ts`, `__tests__/actions/applications.test.ts`, and any new recruiter action test helper.

**Intent**: Keep the real Server Action thin and make orchestration testable against a fake writer/session seam. Define `createSaveRecruiterContactAction(deps)` returning the standard `(previousState, formData)` action, then export a production-bound action for the form. Tests use the factory with fake session and writer dependencies without changing the `useActionState` function signature. Preserve the existing verification-failed behavior and event logging conventions.

**Contract**: The dependency object must provide the session check, contact-writer construction, and event logger needed by the action; production binding must use `requireSession()`, the authenticated Supabase client, and the existing application event logger. Tests must be able to prove authenticated owner success, posted-owner ignoring, validation short-circuiting, persistence failure value retention, session redirect/verification behavior, and no raw persistence error exposure.

### Success Criteria:

#### Automated Verification:

- Server Action tests cover owner success, replacement, name-only save, clear-to-null, contact-only rejection without persistence, ignored posted `user_id`, persistence failure with retained values, verification failure, and inaccessible application handling.
- Type checking passes with the new action state and all existing application fixtures updated.
- Linting passes without suppressions added for the feature.

#### Manual Verification:

- Review the action boundary to confirm authentication precedes persistence, ownership comes only from verified claims/RLS, and the returned success state is authoritative rather than optimistic.

## Phase 3: Responsive Recruiter Detail UI

### Overview

Add the recruiter card, focused editor dialog, responsive detail shell, and success/error interaction states while reusing existing components and keeping route-local UI separate from job details.

### Changes Required:

#### 1. Detail composition and recruiter display card

**Files**: `app/(protected)/applications/[id]/page.tsx`, `app/(protected)/applications/[id]/_components/RecruiterContactCard.tsx`, recruiter display helpers/tests.

**Intent**: Match the Feature 1 design composition without implementing unrelated sidebar sections. Keep hero/job details in the main column and recruiter in the side column on desktop; stack them on narrow screens.

**Contract**: Render three explicit states: name plus contact, name plus `No contact details saved`, and blank/blank as `No recruiter saved` with an `Add recruiter` action. The populated/name-only card uses the accessible `Edit recruiter` trigger. Initials must be derived deterministically from the name with a safe fallback and must not expose null/undefined text.

#### 2. Focused dialog editor and client state

**Files**: `app/(protected)/applications/[id]/_components/RecruiterContactEditor.tsx` (or equivalent route-local client component), focused recruiter form helpers, and component tests.

**Intent**: Reuse `Dialog`, `FormField`, `TextInput`, `Button`, `Alert`, `ErrorSummary`, and `Toast` to provide a small accessible editor. Use the existing action-state/pending/retry pattern, but keep the recruiter form independent from the full application form.

**Contract**: The trigger must be a native button with `aria-label="Edit recruiter"` or `Add recruiter` where appropriate. The dialog must have a labelled heading, explicit labels, field-linked errors using `aria-invalid`/`aria-describedby`, a disabled pending Save, Cancel/Escape/backdrop behavior, focus containment, first-invalid focus, and focus restoration to the trigger. Successful submission closes the dialog and shows the exact generic toast title/body/dismiss semantics; failed submission keeps values and exposes Retry.

### Success Criteria:

#### Automated Verification:

- Component tests cover populated, name-only, empty, accessible trigger labels, initials, dialog open/close, Cancel/Escape focus restoration, keyboard navigation, invalid field association, pending disabled state, retry after failure, clear-to-null, success toast, and returned-contact rendering.
- Detail page tests cover responsive-shell composition and existing load/error/not-found behavior without regressing hero or job details.
- UI tests continue to pass for shared dialog and form-control primitives.

#### Manual Verification:

- At mobile width, confirm the recruiter section stacks cleanly below the main detail content with no horizontal overflow.
- At desktop width, confirm the recruiter card is in the side column and uses the existing Tailwind design tokens, spacing, borders, focus rings, and contrast.
- With keyboard only, confirm trigger → dialog → fields → actions order, first-invalid focus, Escape/Cancel restoration, and visible focus indication.
- Confirm save failure leaves entered values intact and success updates the card immediately with the generic “Changes saved” toast.

## Phase 4: Verification and CI Coverage

### Overview

Complete the layered verification matrix, update database tests for recruiter ownership, define CI-only E2E/a11y coverage, and ensure the feature meets project quality gates.

### Changes Required:

#### 1. Domain, action, component, and detail test coverage

**Files**: `__tests__/lib/applications/`, `__tests__/actions/applications.test.ts`, `__tests__/applications/detail.test.tsx`, new recruiter component tests, and affected fixtures.

**Intent**: Cover the user story and failure modes at the lowest practical layer, keeping pure logic tests deterministic and using injected fakes for repository/action/UI tests.

**Contract**: The acceptance matrix must include create, replace, name-only, contact-only rejection, clear, reload persistence, save failure/retry, ownership isolation, and accessibility semantics. The local test suite must not require Chromium.

#### 2. SQL/RLS ownership verification

**Files**: `supabase/tests/database/applications.test.sql` and mirrored test migration/schema artifacts only if the repository’s database-test setup requires them.

**Intent**: Prove that the owner can read/update both recruiter columns and name-only values, while another user cannot read or update them. Avoid adding a migration when the existing schema is already correct.

**Contract**: SQL assertions must use the existing application test setup and verify both columns under the existing `applications_owner` policy. Update the test file's `select plan(...)` count whenever recruiter assertions are added so the database test remains internally consistent.

#### 3. CI E2E and axe scenarios

**Files**: `e2e/applications.spec.ts`, `e2e/helpers/applications.ts`, and CI configuration only if the existing workflow lacks the required browser job.

**Intent**: Extend the established application E2E conventions with recruiter save, replacement, name-only, contact-only validation, reload persistence, responsive placement, keyboard dialog behavior, and axe checks for populated, empty, validation-error, and save-failure states.

**Contract**: E2E execution is documented as CI-only for this change; no local macOS 13 Chromium run is required for acceptance. Tests must use isolated application data and existing Supabase admin/test helpers.

### Success Criteria:

#### Automated Verification:

- `npm run test -- --coverage` passes with global coverage at or above 80% and `lib/applications/**` coverage at or above 90%.
- `npm run typecheck` passes.
- `npm run lint` passes.
- The production build passes using the repository’s standard build command.
- SQL/RLS tests pass for owner update/read and cross-user isolation.
- CI E2E/axe tests pass for the recruiter acceptance matrix; local Chromium execution is explicitly not required.

#### Manual Verification:

- Smoke-test save, replace, name-only, clear, validation failure, retry, reload persistence, and not-found behavior in a supported browser or CI artifact.
- Review the final diff for SOLID boundaries, readable names, no magic numbers, semantic HTML, ARIA wiring, keyboard access, responsive layout, and no unrelated feature scope.

## Testing Strategy

### Unit Tests:

- Pure recruiter normalization and validation: normalization, nullable conversion, required-name rule, control characters, and named length boundaries.
- Pure display helpers: initials and the three display-state mappings.
- Repository contract: projection, allow-listed update, successful returned row, no visible row, and provider error mapping.

### Integration Tests:

- Server Action with injected session/writer seams, including ownership and failure behavior.
- Detail page composition and recruiter card/editor interactions with existing UI primitives.
- Supabase SQL/RLS owner isolation for recruiter fields.

### Manual Testing Steps:

1. Open an existing application with no recruiter and choose `Add recruiter`.
2. Save name plus email/phone text; verify the card and toast.
3. Edit the contact and save a replacement; reload and verify persistence.
4. Save name only; verify `No contact details saved`.
5. Submit contact without a name; verify the field error and no mutation.
6. Clear both values; verify `No recruiter saved` and the discoverable add action.
7. Simulate a save failure; verify values remain and Retry works.
8. Repeat key flows with keyboard only and inspect mobile/desktop placement.

## Performance Considerations

The detail query adds two scalar nullable columns to an existing single-row projection and the update sends only two columns, so no new index or caching layer is required. Keep the detail read bounded to the existing application ID query and avoid client-side polling or a second broad application fetch.

## Migration Notes

No migration is planned because the canonical schema and existing migration already define `recruiter_name` and `recruiter_contact` as nullable text columns and the owner RLS policy covers application updates. If deployment verification discovers schema drift, create the normal migration and mirror it into the Supabase test setup according to `supabase/migrations/README.md` before implementation proceeds.

## References

- Story: `context/changes/save-recruiter-contact/change.md`
- Research: `context/changes/save-recruiter-contact/research.md`
- Design: `supabase/docs/nextjoblog-mvp-screens.html:3093-3675`
- Schema: `supabase/docs/nextjoblog-supabase-schema-en.md:102-128,269-275`
- Next.js project structure: `node_modules/next/dist/docs/01-app/01-getting-started/02-project-structure.md`
- Detail route: `app/(protected)/applications/[id]/page.tsx:21-53`
- Repository: `lib/applications/repository.ts:24-145`
- UI primitives: `components/ui/Dialog.tsx`, `components/ui/FormField.tsx`, `components/ui/TextInput.tsx`, `components/ui/Toast.tsx`
- Coverage: `vitest.config.mts:13-33`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Domain Contract and Persistence

#### Automated

- [x] 1.1 Recruiter domain tests cover normalization, nullable conversion, validation, and limits — 1c1ae38
- [x] 1.2 Repository tests cover detail projection, allow-listed updates, outcomes, and provider errors — 1c1ae38
- [x] 1.3 Existing application insert/list tests pass with unchanged contracts — 1c1ae38
- [x] 1.4 Application-domain coverage remains at or above 90% across all four metrics — 1c1ae38

#### Manual

- [x] 1.5 Review domain and repository boundaries for explicit names, allow-listed columns, and no generic update abstraction — 1c1ae38

### Phase 2: Authenticated Mutation Flow

#### Automated

- [x] 2.1 Server Action tests cover owner success, replacement, name-only, clear, validation short-circuit, ignored posted user ID, failures, and inaccessible applications — 0e9d5b6
- [x] 2.2 Type checking passes with the new action state and updated fixtures — 0e9d5b6
- [x] 2.3 Linting passes without feature-specific suppressions — 0e9d5b6

#### Manual

- [x] 2.4 Review authentication order, verified ownership source, RLS reliance, and authoritative success state — 0e9d5b6

### Phase 3: Responsive Recruiter Detail UI

#### Automated

- [x] 3.1 Component tests cover display states, dialog behavior, focus, ARIA, pending/retry, clear, toast, and returned contact — dd1bb33
- [x] 3.2 Detail page tests cover responsive-shell composition and existing error/not-found behavior — dd1bb33
- [x] 3.3 Shared dialog and form-control UI tests continue to pass — dd1bb33

#### Manual

- [x] 3.4 Confirm mobile stacking and no horizontal overflow — dd1bb33
- [x] 3.5 Confirm desktop side-column placement and design-token styling — dd1bb33
- [x] 3.6 Confirm keyboard order, focus visibility, first-invalid focus, and focus restoration — dd1bb33
- [x] 3.7 Confirm failure retention and success card/toast updates — dd1bb33

### Phase 4: Verification and CI Coverage

#### Automated

- [x] 4.1 Coverage command passes at 80% global and 90% application-domain thresholds — 2c57e5f
- [x] 4.2 Typecheck passes — 2c57e5f
- [x] 4.3 Lint passes — 2c57e5f
- [x] 4.4 Production build passes — 2c57e5f
- [x] 4.5 SQL/RLS ownership and cross-user isolation tests pass — 2c57e5f
- [x] 4.6 CI E2E/axe recruiter acceptance matrix passes — CI run 46517764824

#### Manual

- [x] 4.7 Smoke-test save, replace, name-only, clear, validation failure, retry, reload, and not-found behavior — 2c57e5f
- [x] 4.8 Review final diff for SOLID, readability, accessibility, responsive behavior, and scope discipline — 2c57e5f
