# Plan: the primitives and decisions of a pull request as a list

Plan unreviewed (unattended delegate run).

## Tasks

| # | Step | Status |
|---|------|--------|
| 1 | Harness: real facts and a fixed clock for the real fixture; before screenshots on the base | done |
| 2 | Spec on the base: #226 and #220 fail (goal-level check) | done |
| 3 | One list component, ordered, with the five-and-toggle, copy and tooltip | done |
| 4 | Left panel slot under the title card; list inside the ledger head | done |
| 5 | Decisions panel opens one entry, expanded and scrolled into view | done |
| 6 | Remove the row above the code | done |
| 7 | Unit and mount tests, e2e for the three real records, after screenshots | done |
| 8 | Review, Lantern map, PR | pending |

## Validation

- `pnpm typecheck`, `pnpm run test:graph:typecheck`, `pnpm lint`
- `pnpm run test:pr-review:e2e`, `pnpm run test:decisions:e2e`
- one full `pnpm test`, alone, at the end

## Non-goals

Record format, skills, loaders, what Copy copies, the rest of the left panel and the Decisions panel.
