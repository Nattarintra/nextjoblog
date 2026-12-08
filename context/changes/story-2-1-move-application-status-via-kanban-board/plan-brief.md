# Move application status via Kanban board — Plan Brief

> Full plan: `context/changes/story-2-1-move-application-status-via-kanban-board/plan.md`
> Research: `context/changes/story-2-1-move-application-status-via-kanban-board/research.md`

## What & Why

Build the Applications Board so a job seeker can move applications between statuses and have every real transition retained in `status_history`. This unblocks Story 1.7, which needs reliable history to show the round before rejection.

## Starting Point

The domain already defines 11 statuses and the list already renders status badges, but the application page has no board, status writer, transition action, or history reader. The database has the initial-history trigger and owner RLS, but no trigger for later status changes.

## Desired End State

The Applications page offers List and Board views. The Board exposes all 11 canonical statuses in horizontally scrollable columns; cards show company, title, and location. Users can choose a target status from an accessible menu, with drag-and-drop as progressive enhancement, and each real transition atomically updates the application and appends one database-owned history row.

## Key Decisions Made

| Decision | Choice | Why | Source |
|---|---|---|---|
| Board columns | All 11 canonical statuses | Prevents applications entering hidden states and keeps the UI aligned with the domain model. | Plan |
| Responsive layout | Horizontal scrolling | Matches the design and supports all 11 columns without inventing grouped statuses. | Research / Plan |
| Primary interaction | Accessible status menu; drag/drop enhancement | Keyboard and assistive-technology users have a complete control path. | Plan |
| History ownership | Database trigger on status update | Keeps status and history atomic across Server Actions and other database paths. | Research |
| Transition ordering | Database-generated monotonic `transition_order` | Makes equal-timestamp history semantically orderable for Story 1.7. | Research |
| Same-status move | No-op with no history row | A history row represents a real transition, not a repeated save. | Research |
| Stale-write guard | Conditional `expectedStatus` match | Prevents an old board card from overwriting a newer status transition. | Plan |

## Scope

**In scope:**

- List/Board view switch on `/applications`.
- All 11 status columns and responsive board cards.
- Accessible target-status menu and drag/drop enhancement.
- Atomic status updates and database-owned history insertion.
- Monotonic history ordering, owner-scoped reader, RLS hardening, SQL/unit/component/E2E tests.
- Conditional status writes using the card’s rendered `expectedStatus`.

**Out of scope:**

- Dashboard analytics, reminders, notifications, or status-specific automation.
- Editing status in the application form.
- Deleting or editing history rows.
- Rejection feedback UI; Story 1.7 consumes the history reader delivered here.

## Architecture / Approach

```text
Applications page
  ├─ list reader → List view
  └─ list reader → Board grouping → Board cards
                                  └─ status menu / drag enhancement
                                       ↓ Server Action
                              focused status writer
                                       ↓ RLS-scoped update
                         applications.status update
                                       ↓ DB trigger
                         status_history insert + order
```

## Phases at a Glance

| Phase | What it delivers | Key risk |
|---|---|---|
| 1. Persistence contract | Atomic transition trigger, ordering field, RLS, ports, readers | Migration correctness and legacy ordering |
| 2. Mutation flow | Validated status service/action and revalidation | Stale or forged transition requests |
| 3. Board experience | All-status board, menu control, drag enhancement, view switch | Responsive width and accessibility |
| 4. Verification | SQL, unit/component, regression, E2E, coverage | Real transition fixtures and CI parity |

**Prerequisites:** Existing Supabase migration mirror and CI database/E2E workflow.  
**Estimated effort:** ~4 phases across several implementation sessions.

## Open Risks & Assumptions

- Existing legacy history rows may not have trustworthy ordering beyond their baseline row; derivation must not invent a prior status.
- Native drag/drop behavior must never be the only way to change status.
- The board will use `?view=board` and default to the existing list view to preserve current URLs and behavior.

## Success Criteria (Summary)

- A user can move any application to any canonical status from the board and see the new column after refresh.
- Every real transition creates exactly one owner-correct history row; same-status moves create none.
- Story 1.7 can read complete, deterministically ordered history through the shared reader contract.
