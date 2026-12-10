# Plan: refuse untouched Ledger anchors and hash bases

## Tasks

| # | Step | Status | Commit |
|---|---|---|---|
| 1 | facts.mjs: symbolTouched, import detection, factsSemanticProblems uses changed lines | done | pending |
| 2 | sync.mjs: changedLines in factsContext, base must be a branch in pr and verify | done | pending |
| 3 | selftest and vitest cases, rule docs, CHANGELOG | done | pending |
| 4 | Lantern map and PR record | todo | |

## Validation

- node skills/lantern-sync/scripts/selftest.mjs
- pnpm run typecheck
- pnpm lint
- pnpm test

## Non-goals

No src/ change, no .facts format change, no version bump. Plan unreviewed (unattended run).
