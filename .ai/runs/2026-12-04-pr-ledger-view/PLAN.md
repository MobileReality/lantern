# Plan: Ledger view in the PR review screen (dev profile only)

## Validation
- pnpm run typecheck, pnpm run lint, pnpm test
- pnpm run test:pr-review:e2e

## Tasks
| # | Step | Status | Commit |
|---|---|---|---|
| 1 | .facts types, parser and dev-gated reader in main, IPC and preload | done | |
| 2 | Pure renderer pieces: symbol spans, per-fact diff, grouping and filters, verify store | done | |
| 3 | Ledger view, code drawer, host and the Ledger entry in the view bar | done | |
| 4 | Fixtures and tests | done | |

## Non-goals
- No change to the .pr grammar, sync.mjs, validate.mjs or any skill.
- No .facts file under .lantern/ committed.
- No change to the files, guide or flow views beyond the Ledger entry.
