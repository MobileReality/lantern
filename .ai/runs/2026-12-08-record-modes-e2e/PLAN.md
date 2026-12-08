# Plan: record-mode variant of the e2e delegate harness

## Validation
- `pnpm run typecheck`, `pnpm run lint`, `pnpm test`
- `pnpm run e2e:delegate -- --record-modes --dry-run`

## Tasks
| # | Step | Status |
|---|---|---|
| 1 | projects, args, plan, cap and estimate for `--record-modes` | todo |
| 2 | project env `LANTERN_RECORD_MODE`, env stripped from the parent, kept-projects listing | todo |
| 3 | per-mode checks in checks.mjs, wiring in verify.mjs | todo |
| 4 | tests, README | todo |
| 5 | the Lantern map and the record | todo |

## Non-goals
- No change to the record rules, protocol.md, sync.mjs or check-skill-use.mjs.
- No live run, no change to docs/primitives.md or the permissions list.
