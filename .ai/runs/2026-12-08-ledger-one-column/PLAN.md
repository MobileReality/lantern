# Plan: Ledger one column, behaviour card, motion, expand all

Plan unreviewed (unattended run).

## Validation
- `pnpm run typecheck`
- `pnpm test`
- `pnpm run lint`

## Tasks
| # | Step | Status | Commit |
|---|---|---|---|
| 1 | Remove side-by-side code rendering, wide thresholds and the resize observer | done | - |
| 2 | Behaviour card (`deltaEl`) shared by the fact row and the drawer head | done | - |
| 3 | Motion: drawer slide, backdrop fade, diff height, reduced motion | done | - |
| 4 | Expand all diffs toggle in the summary bar | done | - |
| 5 | Tests, map | done | - |

## Non-goals
- Drawer side and scope, arrow keys, Flows beside, #153 comment features, `.facts` parser, IPC, main process.
