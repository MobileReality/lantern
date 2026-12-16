# Plan — fix-flaky-load-tests

**Goal:** Remove the cause of the load-dependent timeouts in six test files without raising a timeout.
**Branch:** worktree-agent-a278d8ca49eca523b
**Created:** 2026-12-16T08:30:00Z

## Tasks

| Step | Title                                                         | Status | Commit |
| ---- | ------------------------------------------------------------- | ------ | ------ |
| 1    | Reproduce on the base (two full suites at once, 5 runs)       | done   |        |
| 2    | Batch git check-ignore into one call in lantern-bundle.mjs    | done   |        |
| 3    | Build test repos from a copied template                       | done   |        |
| 4    | Stub the duplicated self-test slice in the harness test       | done   |        |
| 5    | Reproduce on the branch (5 runs) and run one full suite alone | todo   |        |
| 6    | Update the Lantern map                                        | todo   |        |

## Validation

1. `pnpm typecheck`
2. `pnpm lint`
3. `pnpm test`

## Context

The installer asked git once per skill and agent (`git check-ignore -q <path>`, about 58 child processes per
install call, all started at once). Under two full suites that is hundreds of simultaneous git processes.

## Non-goals

- No timeout is raised, no test skipped or deleted, no retry added.
- No change under `src/`, `.github/` or skill behaviour.

## Risks

- A batched `check-ignore --stdin` must answer exactly as the per-path call did.
