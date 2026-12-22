# CI green for PRs into feat/primitives-and-adr

Base: feat/primitives-and-adr at 3a05b02d. Branch to push: fix/ci-linux-e2e-windows-shard.

## Tasks

| # | Step | Status | Commit |
|---|---|---|---|
| 1 | GitHub annotations for Vitest (Windows shards) and Playwright (CI only) | todo | |
| 2 | Push, open the PR, read the annotations | todo | |
| 3 | Fix the Linux e2e cause | todo | |
| 4 | Fix the Windows shard 4 cause | todo | |
| 5 | Full verify, review | todo | |
| 6 | Update the Lantern map and record the PR | todo | |

## Validation

pnpm typecheck; pnpm run test:graph:typecheck; pnpm lint; pnpm run test:pr-review:e2e; pnpm test (once, at the end). PR CI: e2e, Windows shards, test (windows-2022) success.

## Non-goals

No skipped, loosened or retried tests; no timeout changes without evidence; no edits to the PR #233 files.
