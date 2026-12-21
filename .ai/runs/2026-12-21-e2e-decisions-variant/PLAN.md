# Plan: e2e-delegate --decisions variant

Goal: `pnpm run e2e:delegate -- --decisions` runs two projects (use, update) and ends with a stage table that says where primitives and ADRs are read, used and updated.

## Tasks

| # | Step | Status | Commit |
|---|---|---|---|
| 1 | Fixtures: old-style docs, helper with callers, two tasks | done | |
| 2 | Pure checks and evidence extractors in checks.mjs | done | |
| 3 | decisions-verify.mjs gathers evidence, stages.mjs builds and renders the table | done | |
| 4 | plan, run, session, execute, report, workspace wiring and USAGE | done | |
| 5 | Offline tests: pure checks, well-behaved fake, one fake per misbehaviour, the runner against a fake claude | done | |
| 6 | README, map, record | in progress | |

## Validation

- `pnpm typecheck`
- `pnpm lint`
- `node scripts/e2e-delegate/run.mjs --decisions --dry-run`
- `pnpm vitest run test/delegate-e2e-decisions.test.ts test/delegate-e2e-record-modes.test.ts test/delegate-e2e-harness.test.ts`

## Non-goals

- No live run, no change under `skills/`, no change to the standard or record-mode run beyond shared code.
