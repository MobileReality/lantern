# Plan: comments in the Ledger

## Tasks

| # | Step | Status | Commit |
|---|---|---|---|
| 1 | Place on a comment: model, parse, Copy format, shared store registry | done | |
| 2 | Row shape for the Ledger in rows, gutter and layer; optional file pill in tools | done | |
| 3 | `comments/ledger.ts`: slots, line surfaces, box, list, Copy | done | |
| 4 | Wire the Ledger view, drawer, host and lanternview | done | |
| 5 | Tests | done | |
| 6 | Lantern map | todo | |

## Validation

- `pnpm run typecheck`
- `pnpm test`
- `pnpm run lint`

## Non-goals

- `.facts` parser, drawer position, arrow keys, Flow beside, IPC or main process.
- Changing the Copy output of comments without a place.
