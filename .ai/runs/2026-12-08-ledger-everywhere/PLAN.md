# Plan: ledger-everywhere

## Tasks

| # | Step | Status | Commit |
|---|---|---|---|
| 1 | Drop the dev gates (recordModeShown, readPrFacts dev option), flip tests, update skill docs and CHANGELOG | done | - |
| 2 | Update the Lantern map | todo | - |

## Validation

pnpm run typecheck, pnpm run lint, pnpm test, node skills/lantern-sync/scripts/selftest.mjs

## Non-goals

Record modes, sync.mjs, rules files, Ledger look, the dev profile mechanism.
