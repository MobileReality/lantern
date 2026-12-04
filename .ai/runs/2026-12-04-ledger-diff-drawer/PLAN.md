# Plan: ledger drawer without jump, visible diff, before/after

## Tasks

| # | Step | Status | Commit |
|---|---|---|---|
| 1 | Drawer becomes a fixed overlay, `.has-drawer` removed | done | - |
| 2 | Shared line renderer with old/new numbers and sign, tinted via `--df-*` | done | - |
| 3 | Side-by-side Before/After when the ledger is at least 1000 px wide, new files stay unified | done | - |
| 4 | Drawer shows removed lines too | done | - |
| 5 | Tests in test/lantern-ledger-view.test.ts | done | - |

## Validation

- pnpm run typecheck
- pnpm run lint
- pnpm test
- pnpm run test:pr-review:e2e

## Non-goals

Panel hiding, `.facts` parser, IPC, `.lantern/` by hand.
