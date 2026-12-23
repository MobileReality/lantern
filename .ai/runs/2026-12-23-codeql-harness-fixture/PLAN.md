# CodeQL alert 15 on PR #244

## Tasks

| # | step | status | Commit |
|---|---|---|---|
| 1 | Mount `behind?.map ?? fixture` instead of mutating the fixture | todo | |
| 2 | Verify, fresh review, map and PR record | todo | |

## Non-goals

No alert dismissal, no CodeQL config or ignore comment, no `src/` change, no spec change.

## Validation

pnpm typecheck, pnpm lint, pnpm run test:pr-review:e2e
