# Plan: ledger drawer lines

## Tasks

| # | Step | Status | Commit |
|---|---|---|---|
| 1 | Clipped diff reads the real file text for symbol lines; clipped flag says lines are beyond what was loaded | done | pending |
| 2 | Unchanged file lines carry the old number | done | pending |
| 3 | Tests for each case | done | pending |

## Validation

`pnpm run typecheck`, `pnpm test`

## Non-goals

Layout, parser, IPC, `.facts` format, filling gaps of a clipped diff with file lines.
