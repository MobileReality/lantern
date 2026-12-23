# Local comparison shows the whole branch record, Ledger included

Base: origin/main f2d4c6c4. Branch: fix/local-compare-ledger.

## Tasks

| # | Step | Status |
|---|---|---|
| 1 | Read local facts for a comparison, sharing the record's branch and head check; resolve HEAD; revision follows the facts file | done |
| 2 | CLI: say when a comparison cannot be read; refuse an empty --compare | done |
| 3 | Renderer: re-read the Ledger on a new local revision; no raw comparison id or "pull request" wording; harness spec | done |
| 4 | Docs and sync skill text | done |
| 5 | Review, map, record, PR | open |

## Validation

pnpm typecheck, pnpm lint, pnpm test, playwright test/e2e/pr-review-demo.spec.ts, skills/lantern-sync/scripts/selftest.mjs.

## Non-goals

No change to the .facts or .branch format, the REF rule, IPC checks or the refresh triggers.
