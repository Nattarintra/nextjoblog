---
date: 2026-11-30T10:00:20+01:00
researcher: Natta
git_commit: c1768a693f4a01b33a9aabb4c7db20f6c52d7331
branch: feature/save-recruiter-contact
repository: nextjoblog
topic: "Research save-recruiter-contact implementation scope and reusable application patterns"
tags: [research, codebase, applications, recruiter-contact, supabase, testing, accessibility]
status: complete
last_updated: 2026-11-30
last_updated_by: Codex
last_updated_note: "Added follow-up research resolving the five implementation open questions."
---

# Research: Save recruiter contact details on an application

**Date**: 2026-11-30T10:00:20+01:00
**Researcher**: Natta
**Git Commit**: c1768a693f4a01b33a9aabb4c7db20f6c52d7331
**Branch**: feature/save-recruiter-contact
**Repository**: nextjoblog

## Research Question

Explore the `save-recruiter-contact` story before implementation. Read the story, the Applications Feature 1 section of the MVP design, and the Supabase schema; identify how existing components and architecture can be reused; account for SOLID, maintainability, extensibility, testability, accessibility, Tailwind/Next.js structure, and at least 80% test coverage.

The requested schema path `supabase/docs/Nextjoblog-supabase-schema.md` does not exist in this checkout. The canonical repository file is `supabase/docs/nextjoblog-supabase-schema-en.md`. The open-tab path `context/changes/2026-11-30-save-recruiter-contact/change.md` is also absent; the active story is `context/changes/save-recruiter-contact/change.md`.

## Summary

Story 1.5 is a cross-layer addition, not a database migration or a component-only change. The schema already has nullable `applications.recruiter_name` and `applications.recruiter_contact` columns for exactly one contact per application ([schema:102-128](../../../supabase/docs/nextjoblog-supabase-schema-en.md#L102-L128)). RLS already permits owners to update their application rows ([schema:269-275](../../../supabase/docs/nextjoblog-supabase-schema-en.md#L269-L275)).

The missing implementation pieces are the typed contact fields, detail projection, pure validation/normalization, a narrow update port/repository method, a Server Action, recruiter detail card/editor UI, and tests. The existing application detail page, UI primitives, form state patterns, Supabase client injection, and test setup provide suitable seams for reuse.

Recommended shape:

1. Add a dedicated `RecruiterContact` domain type and pure validator/normalizer; do not overload the general required-field validator.
2. Add a dedicated `ApplicationContactWriter`/update port rather than expanding the insert-only `ApplicationWriter` into a broad mutable repository.
3. Read recruiter fields through the existing detail reader and compose a route-local recruiter card beside the existing hero/job-details components.
4. Use a focused recruiter editor, preferably a small route-local form or dialog, backed by a Server Action. Reuse existing `FormField`, `TextInput`, `Button`, `Alert`, focus, pending, and retry patterns.
5. Cover unit, repository, action, component, SQL/RLS, and E2E/a11y cases. The repository already enforces 80% global coverage and 90% for `lib/applications/**` ([vitest.config.mts:13-33](../../../vitest.config.mts#L13-L33)).

## Detailed Findings

### Story and design requirements

- The story requires one contact per application, name-only saves, replacement of an existing contact, and rejection of contact details without a name ([change.md:12-54](change.md#L12-L54)).
- The focused design section starts at the Applications Feature 1 marker ([nextjoblog-mvp-screens.html:3093](../../../supabase/docs/nextjoblog-mvp-screens.html#L3093)). The recruiter card shows a section label, initials avatar, recruiter name, contact detail, and an `aria-label="Edit recruiter"` icon button ([nextjoblog-mvp-screens.html:3481-3492](../../../supabase/docs/nextjoblog-mvp-screens.html#L3481-L3492)).
- The design includes a name-present/contact-missing state, displaying “No contact details saved” ([nextjoblog-mvp-screens.html:3640-3648](../../../supabase/docs/nextjoblog-mvp-screens.html#L3640-L3648)).
- The design mapping confirms the one-contact fields and validation rule ([nextjoblog-mvp-screens.html:4074-4076](../../../supabase/docs/nextjoblog-mvp-screens.html#L4074-L4076)).
- The design’s detail composition separates main and side content ([nextjoblog-mvp-screens.html:3399-3412](../../../supabase/docs/nextjoblog-mvp-screens.html#L3399-L3412)); the current implementation is not yet at that full composition, so the recruiter card should be added as a focused side-content component rather than folded into `JobDetailsCard`.

### Current application architecture

- The detail route authenticates, validates the UUID, reads through `createApplicationDetailReader`, handles provider failures, and calls `notFound()` for missing/RLS-hidden records ([app/(protected)/applications/[id]/page.tsx:21-55](<../../../app/(protected)/applications/%5Bid%5D/page.tsx#L21-L55>)).
- The detail page currently composes only `ApplicationHero` and `JobDetailsCard` ([app/(protected)/applications/[id]/page.tsx:47-53](<../../../app/(protected)/applications/%5Bid%5D/page.tsx#L47-L53>)). Add a `RecruiterContactCard` as a separate sibling component to preserve single responsibility.
- `ApplicationHero` already demonstrates reusable `Card`, `Chip`, `StatusBadge`, and `PostingLink` composition ([ApplicationHero.tsx:10-31](<../../../app/(protected)/applications/%5Bid%5D/_components/ApplicationHero.tsx#L10-L31>)).
- `JobDetailsCard` uses a data-driven `buildJobDetailRows` result and shared `DefinitionList` primitives ([JobDetailsCard.tsx:10-27](<../../../app/(protected)/applications/%5Bid%5D/_components/JobDetailsCard.tsx#L10-L27>)). Do not force recruiter contact into this generic job-details list: it has distinct edit behavior and belongs to its own component.
- `DefinitionRow` already provides an accessible nullable fallback using a visible em dash plus screen-reader “Not provided” ([DefinitionList.tsx:9-23](<../../../app/(protected)/applications/%5Bid%5D/_components/DefinitionList.tsx#L9-L23>)). The recruiter card should use an explicit product message such as “No contact details saved” when the name exists without contact.
- Next.js 16 App Router conventions support the current structure: route `page.tsx` files, dynamic `[id]` segments, and private `_components` folders ([Next.js project structure guide](../../../node_modules/next/dist/docs/01-app/01-getting-started/02-project-structure.md)). Keep route-specific UI under `app/(protected)/applications/[id]/_components/` and shared domain/data logic under `lib/applications/`.

### Type and repository gaps

- `ApplicationDetail` is currently an alias of `NewApplicationRecord`, which contains only required fields, job details, and status ([lib/applications/types.ts:16-67](../../../lib/applications/types.ts#L16-L67)). Add nullable recruiter fields to the detail/read model without adding them to list summaries.
- `DETAIL_COLUMNS` is built from required/job-detail fields and excludes recruiter columns ([lib/applications/repository.ts:24-27](../../../lib/applications/repository.ts#L24-L27)); the detail reader consequently cannot render saved contact data ([lib/applications/repository.ts:114-127](../../../lib/applications/repository.ts#L114-L127)).
- `ApplicationWriter` only supports `insert` ([lib/applications/ports.ts:8-21](../../../lib/applications/ports.ts#L8-L21)). Add a narrow update interface such as `ApplicationContactWriter.updateRecruiterContact(applicationId, contact)` to follow ISP/SRP and keep future updates independently extensible.
- The repository receives a Supabase client via dependency injection and converts provider failures into `ApplicationRepositoryError` with only a safe provider code ([lib/applications/repository.ts:29-35](../../../lib/applications/repository.ts#L29-L35)). Preserve this boundary for contact updates.
- The schema and original migration already contain both nullable fields ([schema:121-125](../../../supabase/docs/nextjoblog-supabase-schema-en.md#L121-L125); [migration:29-30](../../../supabase/migrations/20260902082510_create_tables.sql#L29-L30)). No migration is indicated unless the deployed database is found to differ.

### Validation, mutation, and auth design

- Create a pure recruiter-specific validator/normalizer. Trim both fields; allow name-only; reject contact-only with “Name is required”; normalize both blank fields to `null` to clear an existing contact; reject control characters and enforce named maximum lengths following the existing pure validation style ([validation.ts:59-80](../../../lib/applications/validation.ts#L59-L80), [validation.ts:96-116](../../../lib/applications/validation.ts#L96-L116)).
- Do not impose email-only validation: the story explicitly allows email/phone, and no stricter format rule is specified. Treat contact as flexible text until product requirements define a format contract.
- Implement a Server Action that uses `requireSession()`, derives ownership from verified `claims.sub`, parses only the expected fields, validates them, and calls the injected contact writer. Never trust a posted `user_id`.
- The current action pattern authenticates before persistence and keeps `redirect()` outside `try/catch` ([app/actions/applications.ts:14-41](../../../app/actions/applications.ts#L14-L41)). Preserve that error/redirect behavior and retain submitted values on validation or persistence failure.
- `createServerSupabaseClient()` is the established `@supabase/ssr` boundary ([lib/supabase/server.ts:1-26](../../../lib/supabase/server.ts#L1-L26)); RLS remains the primary ownership guard, with the update filtered by application ID and optionally user ID for clarity.

### Reusable UI and interaction patterns

- Reuse `Card`, `SectionLabel`, `Button`/`ButtonLink`, `FormField`, `TextInput`, `Alert`, `ErrorSummary`, and `PageHeader` rather than creating feature-specific equivalents ([components/ui/Card.tsx:3-8](../../../components/ui/Card.tsx#L3-L8); [FormField.tsx:28-95](../../../components/ui/FormField.tsx#L28-L95); [Button.tsx:25-68](../../../components/ui/Button.tsx#L25-L68)).
- The new-application `ApplicationForm` already demonstrates `useActionState`, injected submit functions for tests, pending state, validation summary, retry, and preserved values ([ApplicationForm.tsx:27-60](<../../../app/(protected)/applications/new/_components/ApplicationForm.tsx#L27-L60>)). Reuse the interaction pattern, but keep recruiter editing narrow rather than embedding the entire application form.
- `ApplicationFormFields` already exposes an `optionalSection` slot, which can inform future full-application edit work; Story 1.5 should still use a dedicated recruiter section/editor to avoid coupling unrelated fields ([ApplicationFormFields.tsx:16-61](<../../../app/(protected)/applications/new/_components/ApplicationFormFields.tsx#L16-L61>)).
- Use native labeled inputs and buttons, `aria-invalid`, `aria-describedby`, an alert/error summary, visible focus styles, first-invalid-field focus, and disabled pending submit. The existing form and UI tests establish these conventions ([ApplicationForm.test.tsx:35-48](../../../__tests__/applications/ApplicationForm.test.tsx#L35-L48); [form-controls.test.tsx:26-76](../../../__tests__/ui/form-controls.test.tsx#L26-L76)).
- The design is responsive/mobile-first: the detail side content stacks on narrow screens and the desktop layout uses a main/side split ([nextjoblog-mvp-screens.html:433-445](../../../supabase/docs/nextjoblog-mvp-screens.html#L433-L445); [nextjoblog-mvp-screens.html:3400-3428](../../../supabase/docs/nextjoblog-mvp-screens.html#L3400-L3428)). Use existing Tailwind tokens and responsive utilities rather than fixed layout values.

### Test strategy and coverage

The project’s coverage gate is already stronger than the requested minimum: global lines/statements/functions/branches are 80%, while `lib/applications/**` is 90% ([vitest.config.mts:13-33](../../../vitest.config.mts#L13-L33)). No recruiter/contact tests exist yet.

Required coverage matrix:

- Pure domain tests: name + contact; name only; contact only rejected; both blank clears; whitespace normalization; control-character and length failures.
- Repository tests: detail projection includes both fields; update sends only recruiter columns; replacement, name-only, clear, provider-error, and inaccessible-row behavior; error mapped to `ApplicationRepositoryError`.
- Server Action tests: authenticated owner path; posted `user_id` ignored; contact-only rejected without update; persistence failure retains values; session redirect/error behavior.
- Component/detail tests: populated contact; name with missing contact; no-contact state; accessible edit label; invalid field association; pending/keyboard behavior; retry after failed save; success confirmation.
- SQL/RLS tests: owner can update both fields and name-only; another user cannot read or update recruiter fields. Existing database tests already exercise application ownership isolation ([supabase/tests/database/applications.test.sql:22-107](../../../supabase/tests/database/applications.test.sql#L22-L107)).
- E2E/a11y tests: save, replace, name-only save, contact-only validation, reload persistence, and axe checks for populated, empty, validation-error, and failure states. Existing application E2E tests provide the route/responsive/a11y convention ([e2e/applications.spec.ts:55-80](../../../e2e/applications.spec.ts#L55-L80)).

### SOLID and maintainability assessment

- Single Responsibility: separate contact validation, persistence, Server Action orchestration, display card, and editor form.
- Open/Closed: model the contact update behind a focused port and composable UI; future contact formats or a contacts table can extend the domain without changing the existing insert flow.
- Liskov Substitution: test the Server Action against the narrow writer interface, not a concrete Supabase client.
- Interface Segregation: do not enlarge `ApplicationWriter` with unrelated update methods; use a contact-specific writer.
- Dependency Inversion: keep Supabase construction in the action/page boundary and inject repository/service dependencies into pure orchestration functions.
- Testability: keep normalization/validation pure, use allow-listed update columns, and inject writer/log/session seams.
- Accessibility and readability: semantic sections, explicit labels, named constants for limits/messages, no magic lengths, no hidden global state, and no clever parsing.

## Code References

- `context/changes/save-recruiter-contact/change.md:12-54` — story, acceptance criteria, one-contact decision, and scope.
- `supabase/docs/nextjoblog-supabase-schema-en.md:102-128` — application schema including recruiter fields.
- `supabase/docs/nextjoblog-supabase-schema-en.md:269-275` — application owner RLS policy.
- `lib/applications/types.ts:16-67` — current application types and missing recruiter fields.
- `lib/applications/ports.ts:8-21` — current read/write port boundaries.
- `lib/applications/repository.ts:24-145` — allow-listed projections and injected Supabase repository.
- `app/(protected)/applications/[id]/page.tsx:21-55` — detail route/auth/error/not-found flow.
- `app/(protected)/applications/[id]/_components/JobDetailsCard.tsx:10-27` — reusable detail-card composition.
- `app/(protected)/applications/[id]/_components/DefinitionList.tsx:9-23` — accessible nullable-value rendering.
- `app/(protected)/applications/new/_components/ApplicationForm.tsx:27-60` — client action-state, retry, pending, and test-injection pattern.
- `components/ui/FormField.tsx:28-95` — label/error/ARIA wiring.
- `vitest.config.mts:13-33` — 80% global and 90% application-domain thresholds.

## Architecture Insights

The codebase already has a sound Server Component → Server Action → injected domain/repository → Supabase/RLS boundary. The feature should fit that architecture rather than add a client-side Supabase mutation or a broad generic update abstraction.

The most maintainable reuse boundary is a route-local `RecruiterContactCard` plus a focused recruiter editor, with pure domain logic in `lib/applications/` and a dedicated update port. The existing detail page can later grow into the design’s main/side grid without requiring recruiter logic to leak into the job-details component.

The schema’s denormalized `user_id`/RLS model means the update must never accept ownership from the browser. A missing or inaccessible application should be treated as not found or an update failure without exposing another user’s data.

## Historical Context (from prior changes)

- `context/archive/2026-11-26-view-application-list-and-details/research.md:41-48` — prior detail research identified the design’s main/side composition and deferred recruiter work to Story 1.5.
- `context/archive/2026-11-26-view-application-list-and-details/research.md:209-224` — prior research documented reusable detail components and the boundary for future recruiter functionality.
- `supabase/migrations/README.md:1-11` — any future database migration must be mirrored into `supabase-test`; current evidence indicates no migration is needed because the columns already exist.

## Related Research

- `context/archive/2026-11-26-view-application-list-and-details/research.md` — prior application list/detail research.
- Existing application tests under `__tests__/applications/`, `__tests__/actions/applications.test.ts`, and `__tests__/lib/applications/` — current implementation and testing conventions.

## Open Questions

1. Should recruiter editing be a dedicated `/applications/[id]/edit` page, an inline card editor, or a dialog? The design exposes only the edit control and does not define the editor template.
2. Should `recruiter_contact` remain flexible text for both email and phone, or should product define a stricter format?
3. When both fields are blank, should the card show “No recruiter saved,” remain visible with an add action, or render an empty editor state?
4. What exact success copy should the toast use: “Recruiter saved” or the design’s generic “Changes saved”?
5. Should the first implementation include the full design side-column layout, or only the recruiter card within the current single-column detail page?

## Follow-up Research 2026-11-30T10:11:39+01:00

The five open questions were investigated against the current App Router structure, existing dialog/accessibility primitives, validation conventions, design templates, and archived application-detail research.

### 1. Editing interaction: use a focused dialog

Recommendation: implement a `RecruiterContactCard` with a focused dialog editor. Reserve `/applications/[id]/edit` for the future full application editor described by Story 1.8.

Evidence and tradeoffs:

- The recruiter card exposes an icon-only `Edit recruiter` button but no navigation target or edit-screen template ([nextjoblog-mvp-screens.html:3481-3491](../../../supabase/docs/nextjoblog-mvp-screens.html#L3481-L3491)).
- The design’s explicit edit-screen state is the broader application edit flow, mapped to Story 1.8, not the two-field recruiter update ([nextjoblog-mvp-screens.html:3376-3397](../../../supabase/docs/nextjoblog-mvp-screens.html#L3376-L3397); [nextjoblog-mvp-screens.html:4074](../../../supabase/docs/nextjoblog-mvp-screens.html#L4074)).
- A dialog preserves the detail-page context and avoids duplicating the full application form for two fields. Inline editing has no established pattern and introduces layout shift/state complexity. A dedicated route would be deep-linkable but would blur recruiter editing with the future full editor.
- The repository already has a dialog primitive with focus initialization/restoration, Escape handling, focus containment, `aria-modal`, and labelled/described semantics ([components/ui/Dialog.tsx:21-59](../../../components/ui/Dialog.tsx#L21-L59)), plus keyboard-navigation tests ([__tests__/protected/ProtectedAppShell.test.tsx:48-114](../../../__tests__/protected/ProtectedAppShell.test.tsx#L48-L114)).

Dialog requirements:

- Native trigger button with `aria-label="Edit recruiter"`.
- Dialog heading wired through `aria-labelledby`; labels and errors use existing `FormField`/`TextInput` wiring.
- `aria-invalid`, `aria-describedby`, and `role="alert"` for validation failures.
- Save disabled while pending; failed saves preserve values and expose retry.
- Cancel/Escape close without mutation and restore focus to the trigger.
- Do not stack a second modal over the existing shell modal system ([useShellModals.ts:3-27](../../../app/(protected)/_components/useShellModals.ts#L3-L27)).

### 2. Contact format: flexible text, not email/phone parsing

Recommendation: accept either email or phone text without format-specific validation. The story says “email/phone number” but defines no syntax or country rules ([change.md:27-44](change.md#L27-L44)); the database columns are unrestricted nullable `text` ([schema:121-123](../../../supabase/docs/nextjoblog-supabase-schema-en.md#L121-L123)).

Concrete contract:

```ts
type RecruiterContactInput = {
  recruiter_name: string;
  recruiter_contact: string;
};

type RecruiterContact = {
  recruiterName: string | null;
  recruiterContact: string | null;
};
```

Normalize by trimming and NFC-normalizing with the existing `normalizeText` behavior ([text.ts:4-6](../../../lib/applications/text.ts#L4-L6)), converting blank strings to `null`, and validating control characters plus the named `MAX_TEXT_LENGTH` limit ([limits.ts:1](../../../lib/applications/limits.ts#L1); [validation.ts:59-80](../../../lib/applications/validation.ts#L59-L80)). Name-only and name-plus-contact are valid. Contact-only fails with the story’s required-name message. Do not reject international phone formats, extensions, LinkedIn URLs, or other reasonable contact text until product requirements define a stricter contract.

### 3. Blank values: valid clear operation with a discoverable empty card

Recommendation: treat both blank fields as a valid clear operation, persist `null`/`null`, keep the Recruiter section visible, and show:

- Section: `Recruiter`
- Empty copy: `No recruiter saved`
- Action: `Add recruiter`

Keep the existing design copy `No contact details saved` for the distinct state where a name exists but contact is absent ([nextjoblog-mvp-screens.html:3640-3648](../../../supabase/docs/nextjoblog-mvp-screens.html#L3640-L3648)). The populated card already remains visible with an edit action ([nextjoblog-mvp-screens.html:3481-3491](../../../supabase/docs/nextjoblog-mvp-screens.html#L3481-L3491)), so hiding the cleared card would make the feature undiscoverable.

Display contract:

| Stored values | Display |
| --- | --- |
| name + contact | Name and contact |
| name + null | Name and `No contact details saved` |
| null + null | `No recruiter saved` and `Add recruiter` |
| null + contact | Invalid; never persist |

### 4. Success feedback: reuse “Changes saved”

Recommendation: use the design’s generic detail-page toast for every successful recruiter mutation:

- Title: `Changes saved`
- Body: `Recruiter details saved.`
- Dismiss label: `Dismiss changes-saved message`

The exact generic title is used by the design’s saved state ([nextjoblog-mvp-screens.html:3556-3558](../../../supabase/docs/nextjoblog-mvp-screens.html#L3556-L3558)) and its mapping describes a generic confirmation after an edit ([nextjoblog-mvp-screens.html:4076](../../../supabase/docs/nextjoblog-mvp-screens.html#L4076)). The reusable Toast supports separate title, body, and dismiss semantics ([components/ui/Toast.tsx:3-31](../../../components/ui/Toast.tsx#L3-L31)). Use the same copy for new contacts, replacements, name-only saves, and clearing.

### 5. Layout scope: add the recruiter slice inside a minimal responsive side-column shell

Recommendation: implement the responsive detail-grid shell now, but only populate it with the recruiter card. Defer status history and CV/cover-letter sections to their owning stories.

The design explicitly separates `col-main` and `col-side` ([nextjoblog-mvp-screens.html:3529-3542](../../../supabase/docs/nextjoblog-mvp-screens.html#L3529-L3542)) and specifies a desktop grid of `minmax(0, 1.6fr) minmax(280px, 1fr)` ([nextjoblog-mvp-screens.html:1349-1365](../../../supabase/docs/nextjoblog-mvp-screens.html#L1349-L1365)). The current implementation is a single-column `max-w-3xl` detail composition ([app/(protected)/applications/[id]/page.tsx:47-53](../../../app/(protected)/applications/%5Bid%5D/page.tsx#L47-L53)).

Staged implementation:

1. Mobile: stack hero, job details, and recruiter card.
2. Desktop: main column contains hero/job details; side column contains only recruiter.
3. Keep `RecruiterContactCard` separate from `JobDetailsCard` because recruiter editing has different state and ownership.
4. Add status history, notes, and document cards only when their stories provide the required data and behavior; prior research recommends these as separate slices ([context/archive/2026-11-26-view-application-list-and-details/research.md:134-138](../../../context/archive/2026-11-26-view-application-list-and-details/research.md#L134-L138)).

### Resulting decision set

The implementation plan can proceed with these resolved choices:

- Focused dialog editor, not inline editing or a recruiter-specific route.
- Flexible trimmed/NFC-normalized contact text, with control-character and named-length validation only.
- Blank/blank clears the contact and leaves a visible `No recruiter saved` card with `Add recruiter`.
- Generic `Changes saved` toast with recruiter-specific body copy.
- Minimal responsive main/side detail shell with recruiter-only side content; other sidebar sections remain out of scope.

Additional tests should assert dialog focus restoration, Escape/Cancel behavior, flexible contact values, clear-to-null persistence, empty-card discoverability, exact toast copy, and responsive placement.
