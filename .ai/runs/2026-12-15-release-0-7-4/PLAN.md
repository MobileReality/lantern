# Plan: release 0.7.4

## Tasks

| # | Step | Status | Commit |
|---|---|---|---|
| 1 | Bump package.json to 0.7.4, cut the 0.7.4 changelog section, add the Ledger line and the link reference | done | pending |

## Validation

- pnpm run typecheck
- pnpm run lint
- node -p "require('./package.json').version"

## Non-goals

No tag, no .github, no dependency, lockfile or source change.
