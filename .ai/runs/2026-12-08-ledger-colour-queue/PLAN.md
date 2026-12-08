# Plan: Ledger colour queue

## Tasks
| # | Step | Status | Commit |
|---|---|---|---|
| 1 | Queue colourLines to 2 at a time; test with 14 segments under a capped highlighter | done | see git log |

## Validation
pnpm run typecheck, pnpm run lint, pnpm test

## Non-goals
syntax-client MAX_PENDING, diffview, verify button, .lantern outside lantern-sync
