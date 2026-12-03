# Plan: drag and wheel scroll for the PR chip strip

## Tasks

| # | Step | Status | Commit |
|---|---|---|---|
| 1 | dragscroll helper, wired into mountPrStrip, css cursor, tests | done | pending |

## Validation

pnpm run typecheck, pnpm run lint, pnpm test

## Non-goals

Plan strip (lanternplanstrip.ts builds its own chips element, not the shared mountPrStrip code), chip look, selection logic.
