# Decision list: open any platform's entry, return focus (plan unreviewed)

## Tasks
| step | status | commit |
|---|---|---|
| 1 lend the entry's platform to one opening; return focus on Escape/close; tests | done | this |
| 2 map and PR record | todo | |

## Non-goals
No look change, no change to "show all" memory or the ledger otherwise.

## Validation
pnpm typecheck; pnpm run test:graph:typecheck; pnpm lint; test:pr-review:e2e; test:decisions:e2e; pnpm test
