# Plan: every changed file anchored in the Ledger

## Tasks

| # | Step | Status |
|---|---|---|
| 1 | selftest cases first, confirmed failing on base | done |
| 2 | factsSemanticProblems reports unanchored changed files | done |
| 3 | rules in facts.md and ledger.md, CHANGELOG line | done |
| 4 | Lantern map and PR record | todo |

## Validation

node skills/lantern-sync/scripts/selftest.mjs, pnpm run typecheck, pnpm lint, pnpm test

## Non-goals

No app changes, no .facts format change, no release.
