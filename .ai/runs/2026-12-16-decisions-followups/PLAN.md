# Plan: decisions follow-ups

## Validation
pnpm typecheck, pnpm lint, targeted vitest, validate.mjs . --settled, one full pnpm test at the end.

## Tasks
| # | Step | Status |
|---|---|---|
| 1 | ADR folder warning test (fails on base) and fix | done |
| 2 | One PRIMITIVE_ID/ADR_SLUG in lantern-kinds, drop unused re-exports and DECISION_KIND | done |
| 3 | Renderer imports main types through @main/lantern | done |
| 4 | Decisions panel strings into the msg catalogue (decisions.*) | done |
| 5 | test-worlds cites copyTemplateFolder with a when-to-use clause | done |
| 6 | Re-map, record, PR | open |

## Non-goals
Panel or parser behaviour beyond these points; scripts/, other skills, .lantern/prs records.
