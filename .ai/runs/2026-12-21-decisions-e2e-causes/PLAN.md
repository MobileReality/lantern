# Plan: the two causes of the first live --decisions failure

The plan was not reviewed (unattended run).

## Validation
- pnpm typecheck, pnpm lint
- targeted vitest: test/delegate-e2e-decisions.test.ts, test/lantern-primitive-levels.test.ts
- node scripts/e2e-delegate/run.mjs --decisions --dry-run
- node skills/lantern-setup/scripts/validate.mjs . --settled
- one full pnpm test at the end

## Tasks
| # | Step | Status | Commit |
|---|---|---|---|
| 1 | one group rule: GROUPS_FROM in sections.mjs, validator warning, harness migration check, skill and format text | done | |
| 2 | update result check: added shared symbol required, expanded accepted with a changed definition; new task text; fake world | done | |
| 3 | protocol.md slug of --adr, README cost line | done | |
| 4 | map re-mapping, PR record | todo | |

## Non-goals
No live run. No change to this repo's own primitives section. use project untouched.
