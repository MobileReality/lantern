# Plan: read the CSS rule without a dynamic RegExp

## Tasks

| # | Step | Status | Commit |
|---|---|---|---|
| 1 | Replace the RegExp-built rule lookup in test/lantern-full-view.test.ts with indexOf/slice | done | see git log |

## Validation

- pnpm run typecheck
- pnpm run lint
- pnpm vitest run test/lantern-full-view.test.ts

## Non-goals

- No change to workspace.css, source files or other tests.
