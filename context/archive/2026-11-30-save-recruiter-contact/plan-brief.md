# Save Recruiter Contact Details — Plan Brief

> Full plan: `context/changes/save-recruiter-contact/plan.md`
> Research: `context/changes/save-recruiter-contact/research.md`

## What & Why

Story 1.5 adds one recruiter or hiring-manager contact to an existing job application. The job seeker can save a name, optionally save flexible contact text such as an email or phone number, replace it later, or clear it. The feature makes follow-up information available directly from the application detail page.

## Starting Point

The Supabase schema already has nullable `recruiter_name` and `recruiter_contact` columns with owner RLS, but the application detail type and projection do not read them. The detail page is currently single-column and has no recruiter editor, while the codebase already has reusable form, dialog, toast, action-state, and repository patterns.

## Desired End State

The detail page shows a recruiter card with populated, name-only, or empty state. On desktop it sits in a side column; on mobile it stacks below the main content. An accessible dialog handles editing, validation, pending state, retry, focus restoration, and success feedback without coupling to the future full application editor.

## Key Decisions Made

| Decision | Choice | Why (1 sentence) | Source |
| --- | --- | --- | --- |
| Editing interaction | Focused dialog | Preserves detail-page context and avoids conflating two-field editing with Story 1.8’s full editor. | Research |
| Contact format | Flexible trimmed/NFC-normalized text | Requirements allow email or phone but define no portable format contract. | Research |
| Empty state | Blank/blank clears and remains discoverable | A visible `No recruiter saved` card with `Add recruiter` prevents the feature from disappearing. | Research |
| Success feedback | `Changes saved` / `Recruiter details saved.` | Reuses the design’s generic detail-page confirmation and existing Toast component. | Research |
| Layout scope | Minimal responsive main/side shell with recruiter only | Matches the design while leaving status, notes, and documents to their own stories. | Research |
| Mutation boundary | Server Action created through `createSaveRecruiterContactAction(deps)` with an injected narrow writer | Preserves the existing auth/data boundary, keeps the standard `useActionState` signature, and makes orchestration testable with fake session/writer dependencies. | Plan |
| Detail type boundary | Explicit `ApplicationDetail` extension over a shared application base | Adds recruiter fields to the detail projection without widening `NewApplicationRecord`, `toInsertRow()`, or the insert contract. | Plan |
| Success synchronization | Return the authoritative contact, update the client card, and call `revalidatePath` for `/applications/[id]` | Keeps immediate UI state and subsequent Server Component renders consistent without a second broad fetch. | Plan |
| Error recovery | Keep dialog open with values and Retry | Prevents data loss and makes transient persistence failures recoverable. | Plan |
| Verification | Layered tests plus CI-only E2E/axe | Meets the coverage requirement while respecting local macOS 13 Chromium constraints. | Plan |

## Scope

**In scope:**

- Recruiter fields in the application detail model and projection.
- Pure normalization/validation and a focused contact update port/repository method.
- Authenticated Server Action with ownership derived from verified session claims.
- Responsive recruiter card and focused accessible dialog editor.
- Replacement, name-only save, clear-to-null, validation errors, retry, toast, and focus behavior.
- Unit, repository, action, component, detail, SQL/RLS, and CI E2E/axe coverage.

**Out of scope:**

- Multiple contacts or a contacts table.
- Email/phone format parsing or outbound communication.
- Full application edit route, status history, notes, and document cards.
- Local Chromium E2E execution.

## Architecture / Approach

```text
Detail Server Component
  ├─ reads recruiter fields through detail repository
  └─ renders RecruiterContactCard + client dialog editor
       └─ Server Action
            ├─ requireSession → verified user ID
            ├─ pure normalize/validate
            └─ injected ApplicationContactWriter → Supabase/RLS
```

The update payload is explicitly limited to `recruiter_name` and `recruiter_contact`; list and insert contracts remain unchanged. The SQL/RLS test plan also updates its `select plan(...)` count when recruiter assertions are added.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. Domain and persistence | Types, validation, detail projection, focused repository update | Breaking typed fixtures or accidentally broad update scope |
| 2. Mutation flow | Authenticated action with stable success/failure state | Ownership leakage or lost form values on failure |
| 3. Detail UI | Responsive card, dialog editor, focus/error/toast behavior | Accessibility and state synchronization |
| 4. Verification and CI | Coverage, RLS, E2E/axe, build/type/lint gates | CI-only browser setup and cross-layer regressions |

**Prerequisites:** Existing application detail route, Supabase schema/RLS, shared UI primitives, and CI browser job.

**Estimated effort:** Approximately 3–4 implementation sessions across 4 phases, including layered tests and CI verification.

## Open Risks & Assumptions

- The requested schema filename is absent; the English schema document is the canonical checkout file.
- No migration is needed unless deployment verification reveals schema drift.
- The existing `Dialog` focus-restoration behavior remains compatible with the recruiter editor’s conditional mounting.
- E2E/axe execution is available in CI even though Chromium is unsupported locally on macOS 13.

## Success Criteria (Summary)

- Owners can save, replace, name-only save, clear, reload, and view recruiter details without exposing another user’s data.
- Invalid contact-only input is blocked accessibly, and failed saves preserve values for retry.
- Global coverage remains at least 80%, application-domain coverage at least 90%, and CI E2E/axe checks pass.
